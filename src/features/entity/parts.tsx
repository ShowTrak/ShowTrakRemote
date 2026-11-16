// The shapes every entity tab is built from.
//
// The desktop's hardware cards share one layout — title, subtitle, a pill that
// says whether the item is watched and whether it is well, the reasons it is
// not, then the conditions being watched — and so do these, drawn in the app's
// card style. They are read-only: watching or unwatching an item is done at the
// desk.

import type { ReactNode } from 'react';
import {
  ScopeCoversClient,
  ScriptColourHex,
  type ClientView,
  type TagView,
} from '@showtrak/server-sdk';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import type { ItemBadge } from '../../lib/entity-format';
import { ScopedIDForClientView } from '../../lib/scope-model';
import type { MetricBucket } from '../../lib/timeline';
import { Card, EmptyState, SectionTitle } from '../../ui/components';
import { useEditing } from '../../ui/form';
import { TagMembership } from '../../ui/tag-membership';
import { FontSize, Radius, Spacing, Tint, useTheme } from '../../ui/theme';
import type { Loaded } from './data';

/** The watched/well pill at a hardware card's right. */
export function ItemPill({ badge }: { badge: ItemBadge }) {
  const T = useTheme();
  const Colour =
    badge.tone === 'bad' ? T.Status.DEGRADED : badge.tone === 'monitored' ? T.Warning : T.TextMuted;
  return (
    <View
      style={[Styles.Pill, { backgroundColor: Tint(Colour, 0.16), borderColor: Tint(Colour, 0.4) }]}
    >
      <MaterialCommunityIcons name={badge.icon} size={13} color={Colour} />
      <Text style={[Styles.PillText, { color: Colour }]}>{badge.label}</Text>
    </View>
  );
}

/** One USB device, display, volume, endpoint, interface or application. */
export function ItemCard({
  title,
  subtitle,
  badge,
  extra,
  issues = [],
  children,
  leading,
}: {
  title: string;
  subtitle?: string | null;
  badge?: ItemBadge | null;
  /** A second small pill beside the title, such as "Default" or "Primary". */
  extra?: string | null;
  issues?: string[];
  children?: ReactNode;
  leading?: ReactNode;
}) {
  const T = useTheme();
  return (
    <Card style={Styles.ItemCard}>
      <View style={Styles.ItemHeader}>
        {leading}
        <View style={Styles.ItemText}>
          <View style={Styles.TitleRow}>
            <Text style={[Styles.ItemTitle, { color: T.Text }]} numberOfLines={2}>
              {title}
            </Text>
            {extra ? (
              <Text style={[Styles.Extra, { color: T.Accent, borderColor: T.Accent }]}>
                {extra}
              </Text>
            ) : null}
          </View>
          {subtitle ? (
            <Text style={[Styles.ItemSub, { color: T.TextMuted }]} selectable>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {badge ? <ItemPill badge={badge} /> : null}
      </View>
      {issues.map((Issue) => (
        <View key={Issue} style={Styles.Issue}>
          <MaterialCommunityIcons name="alert-outline" size={15} color={T.Status.DEGRADED} />
          <Text style={[Styles.IssueText, { color: T.Status.DEGRADED }]}>{Issue}</Text>
        </View>
      ))}
      {children}
    </Card>
  );
}

export interface ConditionRow {
  label: string;
  value: string;
  /** Ticked at the desk: being watched. Unticked rows are dimmed. */
  active?: boolean;
  failing?: boolean;
  /** The client cannot report this. */
  unsupported?: boolean;
}

/** The conditions a monitored item is held to, as label and value. */
export function Conditions({ rows }: { rows: ConditionRow[] }) {
  const T = useTheme();
  if (!rows.length) return null;
  return (
    <View style={[Styles.Conditions, { borderTopColor: T.Border }]}>
      {rows.map((Row) => {
        const Colour = Row.failing ? T.Status.DEGRADED : Row.active ? T.Text : T.TextMuted;
        return (
          <View key={`${Row.label}:${Row.value}`} style={Styles.Condition}>
            <MaterialCommunityIcons
              name={Row.active ? 'checkbox-marked-circle-outline' : 'checkbox-blank-circle-outline'}
              size={15}
              color={Row.failing ? T.Status.DEGRADED : Row.active ? T.Accent : T.TextFaint}
            />
            <Text style={[Styles.ConditionLabel, { color: Colour }]} numberOfLines={2}>
              {Row.label}
            </Text>
            <Text style={[Styles.ConditionValue, { color: Colour }]} numberOfLines={2}>
              {Row.unsupported ? 'Unsupported' : Row.value}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/** A heading and a paragraph: why there is nothing to list, or a warning. */
export function Message({
  title,
  body,
  danger = false,
}: {
  title: string;
  body?: string | null;
  danger?: boolean;
}) {
  const T = useTheme();
  return (
    <Card
      style={
        danger
          ? {
              backgroundColor: Tint(T.Status.DEGRADED, 0.12),
              borderColor: Tint(T.Status.DEGRADED, 0.4),
              borderWidth: 1,
            }
          : undefined
      }
    >
      <Text style={[Styles.MessageTitle, { color: danger ? T.Status.DEGRADED : T.Text }]}>
        {title}
      </Text>
      {body ? <Text style={[Styles.MessageBody, { color: T.TextMuted }]}>{body}</Text> : null}
    </Card>
  );
}

/** A labelled value on a card: "Last Sleep  3 Nov, 14:05". */
export function Line({
  label,
  value,
  failing,
}: {
  label: string;
  value: string;
  failing?: boolean;
}) {
  const T = useTheme();
  return (
    <View style={Styles.Line}>
      <Text style={[Styles.LineLabel, { color: T.TextMuted }]}>{label}</Text>
      <Text style={[Styles.LineValue, { color: failing ? T.Status.DEGRADED : T.Text }]} selectable>
        {value}
      </Text>
    </View>
  );
}

export { SectionTitle };

/**
 * The tags covering an entity, as chips in each tag's colour. Nothing when none do.
 *
 * When tags can be changed right now (EDIT mode and the client permission), it
 * becomes the entity's tag picker instead: a switch per tag. `editable={false}`
 * keeps it read-only regardless.
 */
export function TagChips({
  entity,
  tags,
  editable = true,
}: {
  entity: ClientView;
  tags: TagView[];
  editable?: boolean;
}) {
  const T = useTheme();
  const Editing = useEditing('clientManagement');
  if (editable && Editing.allowed && tags.length) {
    return (
      <>
        <SectionTitle>Tags</SectionTitle>
        <TagMembership
          scopedId={ScopedIDForClientView(entity)}
          groupId={entity.GroupID}
          showEmpty={false}
        />
      </>
    );
  }
  const Tagged = tags.filter((Tag) => ScopeCoversClient(Tag.Scope, entity, tags));
  if (!Tagged.length) return null;
  return (
    <>
      <SectionTitle>Tags</SectionTitle>
      <View style={Styles.Chips}>
        {Tagged.map((Tag) => {
          const Colour = ScriptColourHex(Tag.Colour);
          return (
            <View
              key={Tag.TagID}
              style={[Styles.Chip, { backgroundColor: Tint(Colour, 0.18), borderColor: Colour }]}
            >
              <View style={[Styles.Swatch, { backgroundColor: Colour }]} />
              <Text style={[Styles.ChipText, { color: T.Text }]}>
                {Tag.Slug ? Tag.Slug.toUpperCase() : `TAG ${Tag.TagID}`}
              </Text>
            </View>
          );
        })}
      </View>
    </>
  );
}

/** Wraps a tab's body with its loading, unavailable and error states. */
export function LoadGate<T>({
  loaded,
  children,
  what,
}: {
  loaded: Loaded<T>;
  children: (data: T) => ReactNode;
  /** What is being loaded, for the unavailable message. */
  what: string;
}) {
  const T = useTheme();
  if (loaded.data) return <>{children(loaded.data)}</>;
  if (loaded.loading) {
    return (
      <View style={Styles.Loading}>
        <ActivityIndicator color={T.Accent} />
      </View>
    );
  }
  if (loaded.unavailable) {
    return (
      <EmptyState
        icon="cloud-off-outline"
        title="Not available here"
        body={`The ${what} comes from the ShowTrak server, and this session cannot read it.`}
      />
    );
  }
  return (
    <EmptyState
      icon="alert-circle-outline"
      title="Could not load"
      body={loaded.error || `The server did not return the ${what}.`}
    />
  );
}

/**
 * A reading over the past hour, one bar per minute: the minute's average. A
 * minute with no reading is a short faint stub rather than nothing, so a gap
 * reads as a gap. A breaching minute is orange; a limit draws as a line.
 */
export function MetricBars({
  buckets,
  max = 100,
  min = 0,
  limit,
  unit = '%',
}: {
  buckets: MetricBucket[];
  max?: number;
  min?: number;
  limit?: number | null;
  unit?: string;
}) {
  const T = useTheme();
  const Readings = buckets.filter((Bucket) => Bucket.avg != null);
  if (!Readings.length) {
    return <Text style={[Styles.NoReadings, { color: T.TextMuted }]}>No readings yet</Text>;
  }
  const Span = Math.max(1e-9, max - min);
  const Height = (Value: number) => Math.max(0.03, Math.min(1, (Value - min) / Span));
  const Latest = Readings[Readings.length - 1]?.avg;
  return (
    <View style={Styles.Chart}>
      <View style={[Styles.Bars, { backgroundColor: T.Track }]} accessibilityRole="image">
        {limit != null ? (
          <View
            style={[
              Styles.Limit,
              { bottom: `${Height(limit) * 100}%`, borderColor: T.Status.DEGRADED },
            ]}
          />
        ) : null}
        {buckets.map((Bucket) => (
          <View key={Bucket.start} style={Styles.BarSlot}>
            <View
              style={{
                height: Bucket.avg == null ? 2 : `${Height(Bucket.avg) * 100}%`,
                backgroundColor:
                  Bucket.avg == null ? T.TextFaint : Bucket.breach ? T.Status.DEGRADED : T.Accent,
                opacity: Bucket.avg == null ? 0.4 : 1,
                borderRadius: 1,
              }}
            />
          </View>
        ))}
      </View>
      <View style={Styles.ChartFoot}>
        <Text style={[Styles.ChartLabel, { color: T.TextFaint }]}>1 hour ago</Text>
        {Latest != null ? (
          <Text style={[Styles.ChartLabel, { color: T.TextMuted }]}>
            Now {Number.isInteger(Latest) ? Latest : Latest.toFixed(1)}
            {unit === '%' ? '%' : unit ? ` ${unit}` : ''}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const Styles = StyleSheet.create({
  Chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.Small },
  Chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: Radius.Pill,
    paddingHorizontal: Spacing.Medium,
    paddingVertical: 5,
  },
  Swatch: { width: 8, height: 8, borderRadius: 4 },
  ChipText: { fontSize: FontSize.Caption, fontWeight: '700' },
  Pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: Radius.Pill,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
    alignSelf: 'flex-start',
  },
  PillText: { fontSize: 11, fontWeight: '700' },
  ItemCard: { gap: Spacing.Small },
  ItemHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.Medium },
  ItemText: { flex: 1, gap: 2 },
  TitleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.Small, flexWrap: 'wrap' },
  ItemTitle: { fontSize: FontSize.Body, fontWeight: '600', flexShrink: 1 },
  Extra: {
    fontSize: 10,
    fontWeight: '700',
    borderWidth: 1,
    borderRadius: Radius.Pill,
    paddingHorizontal: 6,
    paddingVertical: 1,
    overflow: 'hidden',
  },
  ItemSub: { fontSize: FontSize.Small },
  Issue: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.Small },
  IssueText: { flex: 1, fontSize: FontSize.Small, fontWeight: '600' },
  Conditions: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.Small,
    gap: Spacing.Small,
  },
  Condition: { flexDirection: 'row', alignItems: 'center', gap: Spacing.Small },
  ConditionLabel: { flex: 1, fontSize: FontSize.Small },
  ConditionValue: {
    fontSize: FontSize.Small,
    fontWeight: '600',
    textAlign: 'right',
    maxWidth: '55%',
  },
  MessageTitle: { fontSize: FontSize.Body, fontWeight: '700' },
  MessageBody: { fontSize: FontSize.Small, lineHeight: 18 },
  Line: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.Medium },
  LineLabel: { fontSize: FontSize.Small },
  LineValue: { flexShrink: 1, fontSize: FontSize.Small, fontWeight: '600', textAlign: 'right' },
  Loading: { padding: Spacing.XXLarge, alignItems: 'center' },
  NoReadings: { fontSize: FontSize.Small, textAlign: 'center', paddingVertical: Spacing.Small },
  Chart: { gap: 4 },
  Bars: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 1,
    borderRadius: Radius.Small,
    padding: 2,
    overflow: 'hidden',
  },
  BarSlot: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  Limit: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: 1,
    borderStyle: 'dashed',
  },
  ChartFoot: { flexDirection: 'row', justifyContent: 'space-between' },
  ChartLabel: { fontSize: FontSize.Caption },
});
