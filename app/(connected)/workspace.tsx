// The workspace — the screen this app exists for.
//
// Two layouts, switching at the same 768px the Web UI's own stylesheet switches
// at (PLAN.md §8.8):
//
//   TABLET and above — groups behind a vertical label rail, fixed 220x100 tiles
//   flowing in rows. The desktop layout.
//
//   PHONE — a single column, each group introduced by a horizontal header, and
//   compact full-width rows instead of cards. This is what the Web UI does under
//   `body.mobile-view`, and for the same reason: a column of 100pt cards means
//   scrolling past four machines to see the fifth, when the question a phone is
//   held to answer is "is anything wrong".
//
// The verbs work the way they do on the desk: pick the machines, then pick the
// action. Long-press anything to start selecting, tap to add and remove, then
// Actions. That ordering matters during a changeover — six machines and one verb
// is one gesture and one tap, where a per-client menu would be twelve.
//
// Tapping outside selection mode opens the client instead, which is the other
// half of what a phone is for: you are at the rack and you want to know what is
// wrong with THIS one.
//
// Above it all sits the tag filter, pinned. Tags are the operator's own
// cross-cutting collections — the one grouping that does not follow the group
// tree — so they are the fastest route from a hundred machines to the four that
// matter. It is a sticky row INSIDE the scroll view rather than a bar above it,
// which is also what keeps it clear of the iOS status bar: the transparent
// header only insets content that is part of the scroll view.
//
// Every entity the server projects as a client appears here: real clients,
// monitoring targets, dummy clients and FreeKiosk terminals. They share one slug
// namespace and one status model, so treating them uniformly is not a
// simplification — it is what the server actually does.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Stack, router } from 'expo-router';
import {
  Alert,
  BackHandler,
  LayoutChangeEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { DeriveClientStatus, type ClientView } from '@showtrak/server-sdk';

import { BuildSections, type Section } from '../../src/lib/sections';
import {
  BuildActions,
  SummariseSelection,
  ToggleGroup,
  ToggleSelected,
  type Action,
} from '../../src/lib/selection';
import { VisibleExecutions } from '../../src/lib/executions';
import {
  useCapabilities,
  useClients,
  useGroups,
  useScriptExecutions,
  useScripts,
  useSession,
  useTags,
} from '../../src/state/hooks';
import { Act, Session } from '../../src/state/session';
import { EmptyState } from '../../src/ui/components';
import { ActionSheet } from '../../src/ui/action-sheet';
import { ExecutionPanel } from '../../src/ui/executions';
import { CompactStatusRow, StatusDot, StatusLabel, StatusTile } from '../../src/ui/status';
import { ALL_TAGS, TagFilter } from '../../src/ui/tag-filter';
import { ModePill } from './_layout';
import {
  Colours,
  FontSize,
  GroupLabelWidth,
  MinTouchTarget,
  PhoneBreakpoint,
  Radius,
  Spacing,
} from '../../src/ui/theme';

export default function WorkspaceScreen() {
  const Clients = useClients();
  const Groups = useGroups();
  const Tags = useTags();
  const Scripts = useScripts();
  const Executions = useScriptExecutions();
  const Capabilities = useCapabilities();
  const { stale, server, demo } = useSession();
  const { width } = useWindowDimensions();
  const Insets = useSafeAreaInsets();
  const Phone = width < PhoneBreakpoint;

  const [SelectedTag, SetSelectedTag] = useState<string | null>(ALL_TAGS);
  const [Selected, SetSelected] = useState<ReadonlySet<string>>(() => new Set<string>());
  const [Selecting, SetSelecting] = useState(false);
  const [SheetOpen, SetSheetOpen] = useState(false);
  const Controller = Session.getController();

  // Counted from the whole workspace, not the filtered view, so the numbers on
  // the chips stay put as the selection changes. A count that moved when you
  // filtered by it would be describing the filter, not the tag.
  //
  // Clients is a dependency because membership is derived from it — a machine
  // coming online changes what a group-scoped tag covers.
  const TagCounts = useMemo(() => {
    const Counts = new Map<string, number>();
    for (const Tag of Tags) {
      const Slug = Tag.Slug || String(Tag.TagID);
      Counts.set(Slug, Controller?.getTagMembers(Slug).length ?? 0);
    }
    return Counts;
  }, [Tags, Clients, Controller]);

  const Visible = useMemo(() => {
    if (!SelectedTag) return Clients;
    const Members = new Set(
      (Controller?.getTagMembers(SelectedTag) ?? []).map((Member) => Member.UUID)
    );
    return Clients.filter((Client) => Members.has(Client.UUID));
  }, [Clients, SelectedTag, Controller]);

  const Sections = useMemo(() => BuildSections(Visible, Groups), [Visible, Groups]);

  // Every execution the server knows about, not just this device's: a script
  // someone started at the desk is still something happening to these machines,
  // and a phone that only showed its own would be a worse view of the room than
  // the desk it is standing next to.
  const LiveExecutions = useMemo(() => VisibleExecutions(Executions), [Executions]);

  // --- Selection -------------------------------------------------------------

  const StopSelecting = useCallback(() => {
    SetSelecting(false);
    SetSelected(new Set<string>());
  }, []);

  const Disconnect = useCallback(() => {
    // Title only, no body. Disconnecting is reversible in two taps and the
    // device stays paired, so there is nothing the operator needs told — a
    // paragraph explaining that just makes them read before they can act.
    Alert.alert('Are you sure you want to disconnect?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        // Ends the session and nothing else. The connected layout watches the
        // status and owns the navigation — doing both here is what made this
        // button appear to do nothing (see the note in _layout.tsx).
        text: 'Disconnect',
        style: 'destructive',
        onPress: () => Session.disconnect(),
      },
    ]);
  }, []);

  // Android's hardware back has to mean something here, and it means two
  // different things: leave selection mode if you are in it, otherwise leave the
  // server. Without this it would exit the app outright — the workspace is
  // reached with a replace, so there is nothing behind it to pop to.
  useHardwareBack(
    useCallback(() => {
      if (Selecting) {
        StopSelecting();
        return true;
      }
      Disconnect();
      return true;
    }, [Selecting, StopSelecting, Disconnect])
  );

  const OpenOrToggle = (client: ClientView) => {
    if (!Selecting) {
      router.push(`/(connected)/client/${encodeURIComponent(client.Slug || client.UUID)}`);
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

  // Built against the FILTERED view, so "select all" means what is on screen. A
  // control that reached past the filter would be selecting machines the
  // operator cannot see.
  const Actions = useMemo(
    () =>
      BuildActions({
        summary: Summary,
        scripts: Scripts,
        capabilities: Capabilities,
        hasSelection: Selected.size > 0,
        allSelected: Visible.length > 0 && Visible.every((Client) => Selected.has(Client.UUID)),
      }),
    [Summary, Scripts, Capabilities, Selected, Visible]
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

      const Failed = Results.filter((Result) => !Result.ok);
      if (!Failed.length) return { ok: true, detail: `Sent to ${Results.length}` };
      // Named counts rather than a bare failure: with a mixed result the
      // operator needs to know how many DID go through before they try again.
      return {
        ok: false,
        detail: `${Failed.length} of ${Results.length} failed — ${Failed[0]?.detail || 'refused'}`,
      };
    },
    [Visible, StopSelecting]
  );

  // --- Chrome ----------------------------------------------------------------

  const Header = (
    <Stack.Screen
      options={{
        headerTitle: () => (
          <View style={Styles.TitleRow}>
            <Text style={Styles.Title} numberOfLines={1}>
              {server?.name || 'Workspace'}
            </Text>
            <ModePill demo={demo} />
          </View>
        ),
        // The root of this stack has nothing to pop to, so the back button is
        // supplied rather than inherited — and it means what back means here:
        // leave the server.
        headerLeft: () => (
          <HeaderButton
            icon="chevron-back"
            label="Servers"
            text={Platform.OS === 'ios' ? 'Servers' : undefined}
            onPress={Disconnect}
          />
        ),
        headerRight: () => (
          <View style={Styles.HeaderRight}>
            <HeaderButton
              icon={Selecting ? 'checkmark-circle' : 'checkmark-circle-outline'}
              label={Selecting ? 'Done selecting' : 'Select clients'}
              tint={Selecting ? Colours.Accent : undefined}
              onPress={() => (Selecting ? StopSelecting() : SetSelecting(true))}
            />
            <HeaderButton
              icon="settings-outline"
              label="Workspace controls"
              onPress={() => router.push('/(connected)/settings')}
            />
          </View>
        ),
      }}
    />
  );

  const Filter = (
    // Always rendered, even with no tags, so the sticky index stays put. An
    // index that moved with the data would pin a group header to the top the
    // first time a workspace had no tags.
    <View style={Styles.StickyBar}>
      <TagFilter tags={Tags} selected={SelectedTag} counts={TagCounts} onSelect={SetSelectedTag} />
    </View>
  );

  return (
    <View style={Styles.Screen}>
      {Header}

      <ScrollView
        contentContainerStyle={[
          Styles.Content,
          // Clear the selection bar when it is up, so the last row is reachable.
          Selecting ? { paddingBottom: Spacing.XLarge * 3 } : null,
        ]}
        // The iOS header is transparent over a blur, so the scroll view insets
        // itself past it rather than starting under the status bar.
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustsScrollIndicatorInsets
        stickyHeaderIndices={[0]}
      >
        {Filter}

        {!Clients.length ? (
          <EmptyState
            title={stale ? 'Not connected' : 'No clients yet'}
            body={
              stale
                ? 'The connection dropped before any state arrived.'
                : 'This workspace has no clients, monitoring targets or terminals set up yet.'
            }
          />
        ) : Sections.length === 0 ? (
          <EmptyState
            title="Nothing in this tag"
            body="No client currently falls under the selected tag. Choose All to see the whole workspace."
          />
        ) : (
          Sections.map((Section_) =>
            Phone ? (
              <PhoneGroup
                key={Section_.key}
                section={Section_}
                selected={Selected}
                selecting={Selecting}
                onPress={OpenOrToggle}
                onLongPress={StartSelecting}
                onPressGroup={ToggleWholeGroup}
              />
            ) : (
              <TabletGroup
                key={Section_.key}
                section={Section_}
                selected={Selected}
                selecting={Selecting}
                onPress={OpenOrToggle}
                onLongPress={StartSelecting}
                onPressGroup={ToggleWholeGroup}
              />
            )
          )
        )}
      </ScrollView>

      {/* Floats above the selection bar when both are up: what a script is
          doing to the room outranks what you have currently got selected. */}
      <ExecutionPanel
        executions={LiveExecutions}
        bottomInset={Insets.bottom + (Selecting ? MinTouchTarget + Spacing.Medium : 0)}
      />

      {/* The Web UI's bottom bar, and only while it has something to say. It is
          not a tab bar — it is the selection and its one verb — so it comes and
          goes with the selection rather than permanently costing a strip of a
          screen whose job is to show as many machines as it can. */}
      {Selecting ? (
        <View style={[Styles.SelectionBar, { paddingBottom: Insets.bottom + Spacing.Small }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear selection"
            onPress={StopSelecting}
            style={({ pressed }) => [Styles.BarIcon, pressed && Styles.Pressed]}
          >
            <Ionicons name="close-circle" size={24} color={Colours.TextMuted} />
          </Pressable>

          <Text style={Styles.BarCount}>
            {Selected.size} selected
            {Summary.entities.length !== Summary.clients.length
              ? ` · ${Summary.clients.length} client${Summary.clients.length === 1 ? '' : 's'}`
              : ''}
          </Text>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Actions"
            onPress={() => SetSheetOpen(true)}
            style={({ pressed }) => [Styles.BarAction, pressed && Styles.Pressed]}
          >
            <Ionicons name="list" size={18} color={Colours.AccentText} />
            <Text style={Styles.BarActionLabel}>Actions</Text>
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

/**
 * Android's hardware back, for this screen.
 *
 * Registered directly rather than left to the navigator because the workspace is
 * the root of its stack: there is no pop to intercept, so without this the press
 * falls through and closes the app — losing the session rather than ending it.
 */
function useHardwareBack(handler: () => boolean) {
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const Subscription = BackHandler.addEventListener('hardwareBackPress', handler);
    return () => Subscription.remove();
  }, [handler]);
}

/** A header icon button, sized to the platform's minimum touch target. */
function HeaderButton({
  icon,
  label,
  text,
  tint,
  onPress,
}: {
  icon: string;
  label: string;
  text?: string;
  tint?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [Styles.HeaderButton, pressed && Styles.Pressed]}
    >
      <Ionicons name={icon as never} size={24} color={tint || Colours.Text} />
      {text ? <Text style={Styles.HeaderButtonText}>{text}</Text> : null}
    </Pressable>
  );
}

/** Status roll-up for a section, or null for the ungrouped catch-all. */
function useSectionStatus(section: Section) {
  const Controller = Session.getController();
  // A group is only healthy when every member is up — the SDK owns that
  // precedence so the phone and the desk agree on the colour.
  return section.slug ? (Controller?.getGroupStatus(section.slug) ?? 'OFFLINE') : null;
}

interface GroupProps {
  section: Section;
  selected: ReadonlySet<string>;
  selecting: boolean;
  onPress: (client: ClientView) => void;
  onLongPress: (client: ClientView) => void;
  onPressGroup: (members: ClientView[]) => void;
}

/**
 * Phone: a horizontal header above a stack of compact rows.
 *
 * The Web UI de-rotates its group rail into exactly this on a narrow screen — a
 * vertical label beside a single-column list wastes the width the list needs
 * most.
 */
function PhoneGroup({
  section,
  selected,
  selecting,
  onPress,
  onLongPress,
  onPressGroup,
}: GroupProps) {
  const Status = useSectionStatus(section);
  const AllIn = section.members.every((Member) => selected.has(Member.UUID));

  return (
    <View style={Styles.PhoneSection}>
      {/* The desktop selects a whole group by clicking its title bar. Same
          gesture here, and it toggles: a second press clears the group rather
          than leaving the operator hunting for how to undo it. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Select group ${section.title}`}
        onPress={() => onPressGroup(section.members)}
        style={({ pressed }) => [
          Styles.PhoneHeader,
          selecting && AllIn && Styles.GroupHeaderSelected,
          pressed && Styles.Pressed,
        ]}
      >
        {Status ? <StatusDot status={Status} /> : null}
        <Text style={Styles.PhoneHeaderText} numberOfLines={1}>
          {section.title}
        </Text>
        <Text style={Styles.PhoneHeaderCount}>
          {section.members.length}
          {Status ? ` · ${StatusLabel[Status]}` : ''}
        </Text>
      </Pressable>

      <View style={Styles.PhoneRows}>
        {section.members.map((Client) => (
          <CompactStatusRow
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
    </View>
  );
}

/** Tablet and above: the desktop layout, vertical rail and all. */
function TabletGroup({
  section,
  selected,
  selecting,
  onPress,
  onLongPress,
  onPressGroup,
}: GroupProps) {
  const Status = useSectionStatus(section);
  const AllIn = section.members.every((Member) => selected.has(Member.UUID));

  // A rotated view keeps its ORIGINAL box for layout: its width becomes the
  // vertical extent on screen. There is no way to say "as tall as my parent"
  // for that, so the section's measured height is fed back in — otherwise a long
  // group name on a one-row group runs past the bar and over the group below.
  const [BarHeight, SetBarHeight] = useState(0);
  const Measure = (Event: LayoutChangeEvent) => {
    const Height = Math.round(Event.nativeEvent.layout.height);
    if (Height !== BarHeight) SetBarHeight(Height);
  };

  return (
    <View style={Styles.Section}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Select group ${section.title}`}
        onPress={() => onPressGroup(section.members)}
        style={({ pressed }) => [
          Styles.GroupLabel,
          selecting && AllIn && Styles.GroupHeaderSelected,
          pressed && Styles.Pressed,
        ]}
      >
        <View
          style={[
            Styles.GroupLabelInner,
            // Until the first layout lands there is no height to rotate into;
            // rendering at zero width avoids a flash of overflowing text.
            { width: Math.max(0, BarHeight - Spacing.Medium) },
          ]}
        >
          {Status ? <StatusDot status={Status} /> : null}
          <Text style={Styles.GroupLabelText} numberOfLines={1}>
            {section.title}
          </Text>
        </View>
      </Pressable>

      <View style={Styles.GroupBody} onLayout={Measure}>
        <Text style={Styles.GroupMeta}>
          {section.members.length} {section.members.length === 1 ? 'client' : 'clients'}
          {Status ? ` · ${StatusLabel[Status]}` : ''}
        </Text>
        <View style={Styles.Tiles}>
          {section.members.map((Client) => (
            <StatusTile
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
      </View>
    </View>
  );
}

const Styles = StyleSheet.create({
  Screen: {
    flex: 1,
  },
  Content: {
    gap: Spacing.Medium,
    paddingBottom: Spacing.XLarge * 2,
  },

  // --- Chrome ---------------------------------------------------------------
  TitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
  },
  Title: {
    flexShrink: 1,
    color: Colours.Text,
    fontSize: FontSize.Title,
    fontWeight: '700',
  },
  HeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    // No gap: each button carries its own horizontal padding, which spaces them
    // from each other AND from the capsule around the pair. A gap here would
    // only do the first of those.
    gap: 0,
  },
  // iOS 26 draws a glass capsule around whatever a custom headerLeft/headerRight
  // renders, and it hugs the content exactly. Without padding of our own the
  // capsule sits about 5pt from the icons — close enough to read as a clipping
  // bug rather than a button. The capsule's OUTER margin is the nav bar's and is
  // already correct, so this grows inward and only adds breathing room.
  HeaderButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minHeight: 32,
    paddingHorizontal: Spacing.Small,
  },
  HeaderButtonText: {
    color: Colours.Text,
    fontSize: FontSize.Body,
  },
  Pressed: {
    opacity: 0.6,
  },
  StickyBar: {
    backgroundColor: 'rgba(12, 9, 28, 0.94)',
  },

  // --- Selection bar --------------------------------------------------------
  SelectionBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Medium,
    paddingHorizontal: Spacing.Medium,
    paddingTop: Spacing.Small,
    backgroundColor: 'rgba(12, 9, 28, 0.96)',
    borderTopWidth: 1,
    borderTopColor: Colours.Border,
  },
  BarIcon: {
    minWidth: 32,
    minHeight: MinTouchTarget - 8,
    justifyContent: 'center',
  },
  BarCount: {
    flex: 1,
    color: Colours.Text,
    fontSize: FontSize.Body,
    fontWeight: '600',
  },
  BarAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
    minHeight: MinTouchTarget - 8,
    paddingHorizontal: Spacing.Large,
    borderRadius: Radius.Large,
    backgroundColor: Colours.Accent,
  },
  BarActionLabel: {
    color: Colours.AccentText,
    fontSize: FontSize.Body,
    fontWeight: '700',
  },

  // --- Phone ---------------------------------------------------------------
  PhoneSection: {
    gap: Spacing.Small,
    paddingHorizontal: Spacing.Medium,
  },
  PhoneHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
    backgroundColor: Colours.SurfaceRaised,
    borderRadius: Radius.Small,
    paddingHorizontal: Spacing.Medium,
    paddingVertical: Spacing.Small,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  GroupHeaderSelected: {
    borderColor: Colours.Accent,
  },
  PhoneHeaderText: {
    flex: 1,
    color: Colours.Text,
    fontSize: FontSize.Caption,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  PhoneHeaderCount: {
    color: Colours.TextFaint,
    fontSize: FontSize.Caption,
  },
  PhoneRows: {
    gap: Spacing.Tight + 2,
  },

  // --- Tablet and above ----------------------------------------------------
  Section: {
    flexDirection: 'row',
    gap: Spacing.Small,
    paddingHorizontal: Spacing.Medium,
  },
  GroupLabel: {
    width: GroupLabelWidth,
    borderRadius: Radius.Small,
    backgroundColor: Colours.SurfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
    // The rotated child is measured on its pre-rotation box, so it can still
    // paint outside this one. Clipping is the backstop for the measurement.
    overflow: 'hidden',
  },
  // Rotated rather than letter-stacked: the Web UI uses writing-mode
  // vertical-rl, and stacked capitals are markedly harder to read at a glance.
  GroupLabelInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.Small,
    height: GroupLabelWidth,
    transform: [{ rotate: '-90deg' }],
  },
  GroupLabelText: {
    flexShrink: 1,
    color: Colours.Text,
    fontSize: FontSize.Caption,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  GroupBody: {
    flex: 1,
    gap: Spacing.Small,
  },
  GroupMeta: {
    color: Colours.TextFaint,
    fontSize: FontSize.Caption,
  },
  Tiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.Small,
    // Tiles are a fixed size, so a wrapping row must not stretch them to the
    // line height. Without this a tablet produced 600pt-tall tiles.
    alignItems: 'flex-start',
  },
});
