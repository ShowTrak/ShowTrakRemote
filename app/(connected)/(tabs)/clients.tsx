// Every machine in the workspace, grouped the way the desk groups them.
//
// On a phone each group is a card of rows, as the Portal app lists things; on a
// tablet (768pt and up, where the Web UI also switches) it is a grid of cards
// with the desk tile's CPU and RAM bars, because there is room for them.
//
// The verbs work the way they do on the desk: pick the machines, then pick the
// action. Long-press anything to start selecting (or tap Select), tap to add and
// remove, then Actions. That ordering matters during a changeover — six machines
// and one verb is one gesture and one tap, where a per-client menu would be
// twelve. Tapping outside selection mode opens the client instead: you are at
// the rack and want to know what is wrong with THIS one.
//
// Two filters narrow the list. Tags are the operator's own cross-cutting
// collections, the one grouping that does not follow the group tree. Status is
// how Home's counters land here: tap "2 Offline" and this opens on those two.
//
// Every entity the server projects as a client appears here: real clients,
// monitoring targets, dummy clients and FreeKiosk terminals. They share one slug
// namespace and one status model, so treating them uniformly is what the server
// actually does.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  BackHandler,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { DeriveClientStatus, type ClientStatus, type ClientView } from '@showtrak/server-sdk';

import { PendingAdoptionSection } from '../../../src/features/adoption';
import { MatchesSearch, SearchWords } from '../../../src/lib/client-search';
import { BuildSections, type Section } from '../../../src/lib/sections';
import {
  BuildActions,
  SummariseSelection,
  ToggleGroup,
  ToggleSelected,
  type Action,
} from '../../../src/lib/selection';
import { VisibleExecutions } from '../../../src/lib/executions';
import {
  useCapabilities,
  useClients,
  useGroups,
  useScriptExecutions,
  useScripts,
  useSession,
  useTags,
} from '../../../src/state/hooks';
import { useBulkActions } from '../../../src/state/bulk';
import { Act, Change, Session } from '../../../src/state/session';
import { ActionSheet } from '../../../src/ui/action-sheet';
import {
  Button,
  EmptyState,
  ListCard,
  SectionLink,
  TextField,
  useSafeSides,
  useTabHeaderInset,
} from '../../../src/ui/components';
import { ExecutionPanel } from '../../../src/ui/executions';
import { ClientRow, ClientTile, StatusDot, StatusLabel } from '../../../src/ui/status';
import { ALL_TAGS, TagFilter } from '../../../src/ui/tag-filter';
import {
  FontSize,
  MinTouchTarget,
  Radius,
  Spacing,
  Tint,
  WideBreakpoint,
  useTheme,
} from '../../../src/ui/theme';

/** Which statuses a filter shows. `attention` is Home's "needs attention". */
export type StatusFilter = ClientStatus | 'attention';

const FILTER_LABEL: Record<StatusFilter, string> = {
  ONLINE: 'Online',
  DEGRADED: 'Degraded',
  OFFLINE: 'Offline',
  IDLE: 'Unassigned',
  attention: 'Needs attention',
};

function IsStatusFilter(value: unknown): value is StatusFilter {
  return typeof value === 'string' && value in FILTER_LABEL;
}

function MatchesStatus(client: ClientView, filter: StatusFilter | null): boolean {
  if (!filter) return true;
  const Status = DeriveClientStatus(client);
  if (filter === 'attention') return Status === 'DEGRADED' || Status === 'OFFLINE';
  return Status === filter;
}

export default function ClientsScreen() {
  const T = useTheme();
  const Clients = useClients();
  const Groups = useGroups();
  const Tags = useTags();
  const Scripts = useScripts();
  const Executions = useScriptExecutions();
  const Capabilities = useCapabilities();
  const { stale } = useSession();
  const { width } = useWindowDimensions();
  const Wide = width >= WideBreakpoint;
  const Inset = useTabHeaderInset(true);
  const Sides = useSafeSides();
  const Params = useLocalSearchParams<{ status?: string }>();

  const [SelectedTag, SetSelectedTag] = useState<string | null>(ALL_TAGS);
  const [Status, SetStatus] = useState<StatusFilter | null>(null);
  const [Selected, SetSelected] = useState<ReadonlySet<string>>(() => new Set<string>());
  const [Selecting, SetSelecting] = useState(false);
  const [SheetOpen, SetSheetOpen] = useState(false);
  const [Query, SetQuery] = useState('');
  const Controller = Session.getController();

  // Home hands a status filter over as a param. Taken into local state so the
  // operator can clear it here, then the param is dropped so coming back to the
  // tab later does not re-apply a filter they already dismissed.
  useEffect(() => {
    if (!IsStatusFilter(Params.status)) return;
    SetStatus(Params.status);
    SetSelectedTag(ALL_TAGS);
    router.setParams({ status: undefined });
  }, [Params.status]);

  // Counted from the whole workspace, not the filtered view, so the numbers on
  // the chips stay put as the selection changes.
  const TagCounts = useMemo(() => {
    const Counts = new Map<string, number>();
    for (const Tag of Tags) {
      const Slug = Tag.Slug || String(Tag.TagID);
      Counts.set(Slug, Controller?.getTagMembers(Slug).length ?? 0);
    }
    return Counts;
  }, [Tags, Clients, Controller]);

  const Visible = useMemo(() => {
    let List = Clients;
    if (SelectedTag) {
      const Members = new Set(
        (Controller?.getTagMembers(SelectedTag) ?? []).map((Member) => Member.UUID)
      );
      List = List.filter((Client) => Members.has(Client.UUID));
    }
    List = List.filter((Client) => MatchesStatus(Client, Status));
    const Words = SearchWords(Query);
    if (Words.length) {
      const GroupTitles = new Map(Groups.map((Group) => [Group.GroupID, Group.Title || '']));
      const TagLabels = new Map<string, string[]>();
      for (const Tag of Tags) {
        const Slug = Tag.Slug || String(Tag.TagID);
        for (const Member of Controller?.getTagMembers(Slug) ?? []) {
          TagLabels.set(Member.UUID, [...(TagLabels.get(Member.UUID) ?? []), Slug]);
        }
      }
      List = List.filter((Client) =>
        MatchesSearch(
          Client,
          Words,
          typeof Client.GroupID === 'number' ? GroupTitles.get(Client.GroupID) : null,
          TagLabels.get(Client.UUID)
        )
      );
    }
    return List;
  }, [Clients, Groups, Tags, SelectedTag, Status, Query, Controller]);

  // Real clients drawing the identify overlay right now, whoever started it. The
  // desk keeps a banner up while any are, because an overlay left on a show
  // screen is the kind of thing an audience notices.
  const Identifying = useMemo(
    () => Clients.filter((Client) => String(Client.Type) === 'client' && Client.Identifying),
    [Clients]
  );

  const Sections = useMemo(() => BuildSections(Visible, Groups), [Visible, Groups]);

  // Every execution the server knows about, not just this device's: a script
  // someone started at the desk is still something happening to these machines.
  const LiveExecutions = useMemo(() => VisibleExecutions(Executions), [Executions]);

  // --- Selection -------------------------------------------------------------

  const StopSelecting = useCallback(() => {
    SetSelecting(false);
    SetSelected(new Set<string>());
  }, []);

  // Android's back leaves selection mode first. Registered on focus, after the
  // tab bar's own handler, so it runs first; it declines when not selecting and
  // the tab bar's "leave the server" takes over.
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android' || !Selecting) return;
      const Subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        StopSelecting();
        return true;
      });
      return () => Subscription.remove();
    }, [Selecting, StopSelecting])
  );

  const OpenOrToggle = (client: ClientView) => {
    if (!Selecting) {
      router.push(`/client/${encodeURIComponent(client.Slug || client.UUID)}`);
      return;
    }
    SetSelected((Current) => ToggleSelected(Current, client.UUID));
  };

  const StartSelecting = (client: ClientView) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    SetSelecting(true);
    SetSelected((Current) => ToggleSelected(Current, client.UUID));
  };

  const ToggleWholeGroup = (members: ClientView[]) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    SetSelecting(true);
    SetSelected((Current) => ToggleGroup(Current, members));
  };

  const Summary = useMemo(() => SummariseSelection(Clients, Selected), [Clients, Selected]);
  const Bulk = useBulkActions(Summary.entities, SheetOpen);

  // Built against the FILTERED view, so "select all" means what is on screen.
  const Actions = useMemo(
    () =>
      BuildActions({
        summary: Summary,
        scripts: Scripts,
        tags: Tags,
        capabilities: Capabilities,
        hasSelection: Selected.size > 0,
        allSelected: Visible.length > 0 && Visible.every((Client) => Selected.has(Client.UUID)),
        bulk: Bulk,
      }),
    [Summary, Scripts, Tags, Capabilities, Selected, Visible, Bulk]
  );

  const RunAction = useCallback(
    async (action: Action): Promise<{ ok: boolean; detail: string }> => {
      const Kind = action.kind;

      if (Kind.type === 'selectAll') {
        SetSelected(new Set(Visible.map((Client) => Client.UUID)));
        return { ok: true, detail: 'Selected' };
      }
      if (Kind.type === 'clear') {
        StopSelecting();
        return { ok: true, detail: 'Cleared' };
      }

      if (Kind.type === 'integratedEvent') {
        return Change((C) => C.rpc?.('TriggerIntegratedEvent', [Kind.eventId, Kind.uuids]));
      }
      if (Kind.type === 'monitorAction') {
        return Summarised(
          await Change<{ Total?: number; Succeeded?: number; Failed?: number }>((C) =>
            C.runMonitoringAction?.(Kind.targetIds, Kind.method, Kind.actionId, Kind.params, null)
          )
        );
      }
      if (Kind.type === 'kioskPoll') {
        return Summarised(await Change((C) => C.freeKioskRunNow?.(Kind.uuids)));
      }
      if (Kind.type === 'kioskCommand') {
        return Summarised(await Change((C) => C.freeKioskCommand?.(Kind.uuids, Kind.commandId)));
      }
      if (Kind.type === 'runChecks' || Kind.type === 'resetDummy') {
        const Each =
          Kind.type === 'runChecks'
            ? Kind.targetIds.map((Id) =>
                // Answers the raw result, or null when the monitor is gone,
                // rather than an [Err, Data] tuple.
                Change((C) => C.rpc?.('RunAllMonitoringChecksNow', [String(Id)])).then((R) =>
                  R.ok && R.data === null ? { ok: false, detail: 'Monitor not found' } : R
                )
              )
            : Kind.uuids.map((Uuid) => Change((C) => C.rpc?.('ResetDummyClientToIdle', [Uuid])));
        return Combined(await Promise.all(Each));
      }

      // One call per target: the control API addresses a single slug at a time,
      // and fanning out in parallel keeps a twelve-machine wake to one round
      // trip's worth of wall clock rather than twelve.
      const Results = await Promise.all(
        Kind.targets.map((Slug) =>
          Act((Controller_) => {
            if (Kind.type === 'script') return Controller_.runScriptOnClient(Slug, Kind.scriptId);
            if (Kind.type === 'identify') return Controller_.identify(Slug);
            if (Kind.type === 'stopIdentify') return Controller_.stopIdentify(Slug);
            return Controller_.wolClient(Slug);
          })
        )
      );

      return Combined(Results);
    },
    [Visible, StopSelecting]
  );

  const Filtered = SelectedTag !== ALL_TAGS || Status !== null || Query.trim() !== '';

  return (
    <View style={Styles.Screen}>
      <ScrollView
        style={Sides}
        contentContainerStyle={[
          Styles.Content,
          Inset.content,
          // Clear the selection bar when it is up, so the last row is reachable.
          Selecting ? { paddingBottom: Spacing.XXLarge * 3 } : null,
        ]}
        contentInsetAdjustmentBehavior={Inset.behaviour}
        scrollIndicatorInsets={Inset.indicator}
      >
        {/* --- Filters and selection ------------------------------------------ */}
        <View style={Styles.Toolbar}>
          <Text style={[Styles.Count, { color: T.TextMuted }]}>
            {Visible.length} {Visible.length === 1 ? 'client' : 'clients'}
            {Filtered ? ` of ${Clients.length}` : ''}
          </Text>
          {Clients.length ? (
            <SectionLink
              label={Selecting ? 'Done' : 'Select'}
              onPress={() => (Selecting ? StopSelecting() : SetSelecting(true))}
            />
          ) : null}
        </View>

        {Status ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Showing ${FILTER_LABEL[Status]}. Clear filter`}
            onPress={() => SetStatus(null)}
            style={({ pressed }) => [
              Styles.FilterChip,
              {
                backgroundColor: Tint(FilterColour(Status, T.Status), 0.18),
                borderColor: FilterColour(Status, T.Status),
              },
              pressed && { opacity: 0.7 },
            ]}
          >
            <Text style={[Styles.FilterLabel, { color: T.Text }]}>
              Showing {FILTER_LABEL[Status].toLowerCase()}
            </Text>
            <MaterialCommunityIcons name="close" size={16} color={T.Text} />
          </Pressable>
        ) : null}

        <TextField
          value={Query}
          onChangeText={SetQuery}
          placeholder="Search name, address, group or tag"
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="while-editing"
          returnKeyType="search"
          accessibilityLabel="Search clients"
          style={{ marginBottom: Spacing.Medium }}
        />

        {Identifying.length && Capabilities.identify ? (
          <View
            style={[
              Styles.IdentifyBanner,
              { backgroundColor: Tint(T.Success, 0.15), borderColor: T.Success },
            ]}
          >
            <MaterialCommunityIcons name="access-point" size={20} color={T.Success} />
            <Text style={[Styles.FilterLabel, { color: T.Text, flex: 1 }]}>
              You are currently identifying {Identifying.length}{' '}
              {Identifying.length === 1 ? 'client' : 'clients'}
            </Text>
            <Button
              label="Stop all"
              small
              onPress={async () =>
                Combined(
                  await Promise.all(
                    Identifying.map((Client) =>
                      Act((C) => C.stopIdentify(Client.Slug || Client.UUID))
                    )
                  )
                )
              }
            />
          </View>
        ) : null}

        <TagFilter
          tags={Tags}
          selected={SelectedTag}
          counts={TagCounts}
          onSelect={SetSelectedTag}
        />

        {/* Devices waiting for adoption, above the groups as on the desk. Only
            in Edit mode, and only when there are some. */}
        <PendingAdoptionSection />

        {/* --- The list --------------------------------------------------------- */}
        {!Clients.length ? (
          <EmptyState
            icon="monitor-off"
            title={stale ? 'Not connected' : 'No clients yet'}
            body={
              stale
                ? 'The connection dropped before any state arrived.'
                : 'This workspace has no clients, monitoring targets or terminals set up yet.'
            }
          />
        ) : Sections.length === 0 ? (
          <EmptyState
            icon={Status === 'attention' ? 'check-circle-outline' : 'filter-variant-remove'}
            title={Status === 'attention' ? 'Nothing needs attention' : 'Nothing matches'}
            body={
              Status === 'attention'
                ? 'Every client in view is online.'
                : 'No client falls under this filter right now.'
            }
          />
        ) : (
          Sections.map((Section_) => (
            <GroupSection
              key={Section_.key}
              section={Section_}
              wide={Wide}
              selected={Selected}
              selecting={Selecting}
              onPress={OpenOrToggle}
              onLongPress={StartSelecting}
              onPressGroup={ToggleWholeGroup}
            />
          ))
        )}
      </ScrollView>

      {/* Floats above the selection bar when both are up: what a script is
          doing to the room outranks what you have currently got selected. */}
      <ExecutionPanel
        executions={LiveExecutions}
        bottomInset={Selecting ? MinTouchTarget + Spacing.Large : 0}
      />

      {/* The selection and its one verb, only while selecting. */}
      {Selecting ? (
        <View style={[Styles.SelectionBar, { backgroundColor: T.Sheet, borderColor: T.Border }]}>
          <Text style={[Styles.BarCount, { color: T.Text }]} numberOfLines={1}>
            {Selected.size} selected
            {Summary.entities.length !== Summary.clients.length
              ? ` · ${Summary.clients.length} client${Summary.clients.length === 1 ? '' : 's'}`
              : ''}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Actions"
            onPress={() => SetSheetOpen(true)}
            style={({ pressed }) => [
              Styles.BarAction,
              { backgroundColor: T.Accent },
              pressed && { opacity: 0.85 },
            ]}
          >
            <MaterialCommunityIcons name="lightning-bolt" size={18} color={T.AccentText} />
            <Text style={[Styles.BarActionLabel, { color: T.AccentText }]}>Actions</Text>
          </Pressable>
        </View>
      ) : null}

      <ActionSheet
        visible={SheetOpen}
        title={`${Selected.size} selected`}
        actions={Actions}
        onClose={() => SetSheetOpen(false)}
        onRun={RunAction}
      />
    </View>
  );
}

/** One outcome from many calls, naming how many failed. */
function Combined(results: { ok: boolean; detail: string }[]): { ok: boolean; detail: string } {
  const Failed = results.filter((Result) => !Result.ok);
  if (!Failed.length) return { ok: true, detail: `Sent to ${results.length}` };
  // Named counts rather than a bare failure: with a mixed result the
  // operator needs to know how many DID go through before they try again.
  return {
    ok: false,
    detail: `${Failed.length} of ${results.length} failed — ${Failed[0]?.detail || 'refused'}`,
  };
}

/** A fan-out the server ran itself and summarised as Total / Succeeded / Failed. */
function Summarised(result: { ok: boolean; detail: string; data?: unknown }): {
  ok: boolean;
  detail: string;
} {
  if (!result.ok) return result;
  const Summary = result.data as
    | {
        Total?: number;
        Succeeded?: number;
        Failed?: number;
        Results?: { Success?: boolean; Error?: string }[];
      }
    | undefined;
  if (Summary && typeof Summary.Failed === 'number' && Summary.Failed > 0) {
    const Reason = Summary.Results?.find((Entry) => !Entry.Success)?.Error;
    return {
      ok: false,
      detail: `${Summary.Succeeded ?? 0} of ${Summary.Total ?? 0} succeeded — ${Reason || 'failed'}`,
    };
  }
  return { ok: true, detail: 'Done' };
}

function FilterColour(filter: StatusFilter, colours: Record<ClientStatus, string>): string {
  return filter === 'attention' ? colours.OFFLINE : colours[filter];
}

/** Status roll-up for a section, or null for the ungrouped catch-all. */
function useSectionStatus(section: Section): ClientStatus | null {
  const Controller = Session.getController();
  // A group is only healthy when every member is up — the SDK owns that
  // precedence so the phone and the desk agree on the colour.
  return section.slug ? (Controller?.getGroupStatus(section.slug) ?? 'OFFLINE') : null;
}

function GroupSection({
  section,
  wide,
  selected,
  selecting,
  onPress,
  onLongPress,
  onPressGroup,
}: {
  section: Section;
  wide: boolean;
  selected: ReadonlySet<string>;
  selecting: boolean;
  onPress: (client: ClientView) => void;
  onLongPress: (client: ClientView) => void;
  onPressGroup: (members: ClientView[]) => void;
}) {
  const T = useTheme();
  const Status = useSectionStatus(section);
  const AllIn = selecting && section.members.every((Member) => selected.has(Member.UUID));
  const Online = section.members.filter((Member) => DeriveClientStatus(Member) === 'ONLINE').length;

  return (
    <View style={Styles.Section}>
      {/* The desktop selects a whole group by clicking its title. Same gesture
          here, and it toggles: a second press clears the group. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Select group ${section.title}`}
        onPress={() => onPressGroup(section.members)}
        hitSlop={6}
        style={({ pressed }) => [Styles.GroupHeader, pressed && { opacity: 0.6 }]}
      >
        {Status ? <StatusDot status={Status} size={8} /> : null}
        <Text
          style={[Styles.GroupTitle, { color: AllIn ? T.Accent : T.TextMuted }]}
          numberOfLines={1}
        >
          {section.title}
        </Text>
        <Text style={[Styles.GroupMeta, { color: Status ? T.Status[Status] : T.TextFaint }]}>
          {Status && Status !== 'ONLINE'
            ? StatusLabel[Status]
            : `${Online} of ${section.members.length} online`}
        </Text>
      </Pressable>

      {wide ? (
        <View style={Styles.Tiles}>
          {section.members.map((Client) => (
            <ClientTile
              key={Client.UUID}
              client={Client}
              status={DeriveClientStatus(Client)}
              selected={selecting && selected.has(Client.UUID)}
              showSelection={selecting}
              onPress={() => onPress(Client)}
              onLongPress={() => onLongPress(Client)}
            />
          ))}
        </View>
      ) : (
        <ListCard>
          {section.members.map((Client, Index) => (
            <ClientRow
              key={Client.UUID}
              client={Client}
              status={DeriveClientStatus(Client)}
              selected={selecting && selected.has(Client.UUID)}
              showSelection={selecting}
              onPress={() => onPress(Client)}
              onLongPress={() => onLongPress(Client)}
              last={Index === section.members.length - 1}
            />
          ))}
        </ListCard>
      )}
    </View>
  );
}

const Styles = StyleSheet.create({
  Screen: {
    flex: 1,
  },
  Content: {
    padding: Spacing.Large,
    gap: Spacing.Medium,
    paddingBottom: Spacing.XXLarge,
  },
  Toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 32,
  },
  Count: {
    fontSize: FontSize.Small,
  },
  FilterChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
    minHeight: 36,
    paddingHorizontal: Spacing.Medium,
    borderRadius: Radius.Pill,
    borderWidth: 1,
  },
  FilterLabel: {
    fontSize: FontSize.Small,
    fontWeight: '600',
  },
  Section: {
    gap: Spacing.Small,
  },
  GroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
    marginTop: Spacing.Small,
    minHeight: 28,
  },
  GroupTitle: {
    flex: 1,
    fontSize: FontSize.Caption,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  GroupMeta: {
    fontSize: FontSize.Caption,
    fontWeight: '600',
  },
  Tiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.Medium,
    // Tiles are a fixed width, so a wrapping row must not stretch them.
    alignItems: 'flex-start',
  },
  IdentifyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
    padding: Spacing.Medium,
    borderRadius: Radius.Large,
    borderWidth: 1,
    marginBottom: Spacing.Medium,
  },
  SelectionBar: {
    position: 'absolute',
    left: Spacing.Large,
    right: Spacing.Large,
    bottom: Spacing.Small,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Medium,
    paddingLeft: Spacing.Large,
    paddingRight: Spacing.Small,
    paddingVertical: Spacing.Small,
    borderRadius: Radius.Pill,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000000',
    shadowOpacity: 0.3,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  BarCount: {
    flex: 1,
    fontSize: FontSize.Body,
    fontWeight: '600',
  },
  BarAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
    minHeight: MinTouchTarget - 8,
    paddingHorizontal: Spacing.Large,
    borderRadius: Radius.Pill,
  },
  BarActionLabel: {
    fontSize: FontSize.Body,
    fontWeight: '700',
  },
});
