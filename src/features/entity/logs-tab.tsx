// The Logs tab: an entity's slice of the server's audit log - its status
// changes, the edits made to it and the actions run on it, over the past 24
// hours, newest first.
//
// The desktop updates this live from a push the control API does not carry, so
// the phone polls instead, merging new entries in by ID rather than reloading
// what it already has.

import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import {
  EntityAddress,
  type AuditCategory,
  type AuditLogEntry,
  type AuditLogQuery,
} from '@showtrak/server-sdk';

import {
  AuditChangeText,
  AuditDayLabel,
  AuditMeta,
  AuditTime,
  MergeAuditEntries,
} from '../../lib/entity-format';
import { Session } from '../../state/session';
import { Button, Card, EmptyState, Segmented, TextField } from '../../ui/components';
import { FontSize, Spacing, useTheme, type Palette } from '../../ui/theme';

const POLL_MS = 15_000;
const PAGE = 200;

const CATEGORIES = [
  { value: '', label: 'All' },
  { value: 'status', label: 'Status' },
  { value: 'edit', label: 'Edits' },
  { value: 'action', label: 'Actions' },
] as const;

function DotColour(entry: AuditLogEntry, t: Palette): string {
  if (entry.Category === 'edit' || entry.Category === 'action') return t.Info;
  switch (entry.Severity) {
    case 'success':
      return t.Status.ONLINE;
    case 'warning':
      return t.Status.DEGRADED;
    case 'error':
      return t.Status.OFFLINE;
    default:
      return t.TextMuted;
  }
}

export function LogsTab({ uuid }: { uuid: string }) {
  const T = useTheme();
  const Address = EntityAddress(uuid);
  const [Category, SetCategory] = useState<'' | AuditCategory>('');
  const [Search, SetSearch] = useState('');
  const [Debounced, SetDebounced] = useState('');
  const [Entries, SetEntries] = useState<AuditLogEntry[]>([]);
  const [HasMore, SetHasMore] = useState(false);
  const [Loading, SetLoading] = useState(true);
  const [Unavailable, SetUnavailable] = useState(false);
  const Generation = useRef(0);

  useEffect(() => {
    const Timer = setTimeout(() => SetDebounced(Search.trim()), 250);
    return () => clearTimeout(Timer);
  }, [Search]);

  const Query = useCallback(
    (Extra: Partial<AuditLogQuery> = {}): AuditLogQuery => ({
      EntityType: Address.type,
      EntityID: Address.id,
      ...(Category ? { Category } : {}),
      ...(Debounced ? { Search: Debounced.slice(0, 200) } : {}),
      Limit: PAGE,
      ...Extra,
    }),
    [Address.type, Address.id, Category, Debounced]
  );

  // A filter change starts over; a poll merges the newest page in.
  const Load = useCallback(
    async (Mode: 'reset' | 'poll') => {
      const Controller = Session.getController();
      if (!Controller?.getAuditLog) {
        SetUnavailable(true);
        SetLoading(false);
        return;
      }
      const Mine = Mode === 'reset' ? ++Generation.current : Generation.current;
      const Result = await Controller.getAuditLog(Query());
      if (Mine !== Generation.current) return;
      SetLoading(false);
      if (!Result.ok) {
        SetUnavailable(true);
        return;
      }
      SetUnavailable(false);
      const Page = Result.result;
      if (Mode === 'reset') {
        SetEntries(Page.Entries);
        SetHasMore(Page.HasMore);
      } else {
        SetEntries((Current) => MergeAuditEntries(Current, Page.Entries));
      }
    },
    [Query]
  );

  useEffect(() => {
    SetLoading(true);
    void Load('reset');
  }, [Load]);

  useFocusEffect(
    useCallback(() => {
      const Timer = setInterval(() => void Load('poll'), POLL_MS);
      return () => clearInterval(Timer);
    }, [Load])
  );

  const LoadOlder = async () => {
    const Controller = Session.getController();
    const Oldest = Entries[Entries.length - 1];
    if (!Controller?.getAuditLog || !Oldest) return;
    const Result = await Controller.getAuditLog(Query({ BeforeID: Oldest.ID }));
    if (!Result.ok) return { ok: false, detail: 'The server did not return older entries.' };
    SetEntries((Current) => MergeAuditEntries(Current, Result.result.Entries));
    SetHasMore(Result.result.HasMore);
    return;
  };

  if (Unavailable) {
    return (
      <EmptyState
        icon="cloud-off-outline"
        title="Not available here"
        body="The log comes from the ShowTrak server, and this session cannot read it."
      />
    );
  }

  let LastDay = '';
  return (
    <>
      <TextField
        value={Search}
        onChangeText={SetSearch}
        placeholder="Search..."
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel="Search the log"
        returnKeyType="search"
      />
      <Segmented options={CATEGORIES} value={Category} onChange={SetCategory} />

      {Loading ? (
        <ActivityIndicator color={T.Accent} style={Styles.Spinner} />
      ) : !Entries.length ? (
        <EmptyState
          icon="text-box-search-outline"
          title={
            Category || Debounced ? 'No entries match.' : 'Nothing recorded in the last 24 hours.'
          }
        />
      ) : (
        <Card style={Styles.List}>
          {Entries.map((Entry) => {
            const Day = AuditDayLabel(Entry.Timestamp);
            const Divider = Day !== LastDay;
            LastDay = Day;
            const Meta = AuditMeta(Entry);
            return (
              <View key={Entry.ID}>
                {Divider ? <Text style={[Styles.Day, { color: T.TextMuted }]}>{Day}</Text> : null}
                <View style={Styles.Entry}>
                  <Text style={[Styles.Time, { color: T.TextMuted }]}>
                    {AuditTime(Entry.Timestamp)}
                  </Text>
                  <View style={[Styles.Dot, { backgroundColor: DotColour(Entry, T) }]} />
                  <View style={Styles.Body}>
                    <Text style={[Styles.Summary, { color: T.Text }]}>
                      {Entry.Summary.map((Segment, Index) => (
                        <Text
                          key={Index}
                          style={
                            Segment.H === 'device'
                              ? { color: T.Info, fontWeight: '600' }
                              : Segment.H
                                ? { fontWeight: '700' }
                                : undefined
                          }
                        >
                          {Segment.T}
                        </Text>
                      ))}
                    </Text>
                    {Entry.Changes.map((Change) => (
                      <Text key={Change.Field} style={[Styles.Detail, { color: T.TextMuted }]}>
                        {AuditChangeText(Change)}
                      </Text>
                    ))}
                    {Entry.Details.map((Detail) => (
                      <Text key={Detail} style={[Styles.Detail, { color: T.TextMuted }]}>
                        • {Detail}
                      </Text>
                    ))}
                    {Meta ? (
                      <Text style={[Styles.Meta, { color: T.TextFaint }]}>{Meta}</Text>
                    ) : null}
                  </View>
                </View>
              </View>
            );
          })}
        </Card>
      )}

      {HasMore && !Loading ? <Button label="Load Older" onPress={LoadOlder} /> : null}
    </>
  );
}

const Styles = StyleSheet.create({
  Spinner: { padding: Spacing.XLarge },
  List: { gap: Spacing.Medium },
  Day: {
    fontSize: FontSize.Caption,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: Spacing.Small,
  },
  Entry: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.Small },
  Time: { fontSize: FontSize.Caption, fontVariant: ['tabular-nums'], width: 58, paddingTop: 1 },
  Dot: { width: 8, height: 8, borderRadius: 4, marginTop: 5 },
  Body: { flex: 1, gap: 2 },
  Summary: { fontSize: FontSize.Small, lineHeight: 18 },
  Detail: { fontSize: FontSize.Caption },
  Meta: { fontSize: FontSize.Caption },
});
