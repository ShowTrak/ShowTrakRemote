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
// Above both sits the tag filter. Tags are the operator's own cross-cutting
// collections — the one grouping that does not follow the group tree — so they
// are the fastest route from a hundred machines to the four that matter.
//
// Every entity the server projects as a client appears here: real clients,
// monitoring targets, dummy clients and FreeKiosk terminals. They share one slug
// namespace and one status model, so treating them uniformly is not a
// simplification — it is what the server actually does.

import { useMemo, useState } from 'react';
import { router } from 'expo-router';
import {
  LayoutChangeEvent,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { DeriveClientStatus, type ClientView } from '@showtrak/server-sdk';

import { BuildSections, type Section } from '../../src/lib/sections';
import { useClients, useGroups, useSession, useTags } from '../../src/state/hooks';
import { Session } from '../../src/state/session';
import { EmptyState } from '../../src/ui/components';
import { CompactStatusRow, StatusDot, StatusLabel, StatusTile } from '../../src/ui/status';
import { ALL_TAGS, TagFilter } from '../../src/ui/tag-filter';
import {
  Colours,
  FontSize,
  GroupLabelWidth,
  PhoneBreakpoint,
  Radius,
  Spacing,
} from '../../src/ui/theme';

export default function ClientsScreen() {
  const Clients = useClients();
  const Groups = useGroups();
  const Tags = useTags();
  const { stale } = useSession();
  const { width } = useWindowDimensions();
  const Phone = width < PhoneBreakpoint;

  const [SelectedTag, SetSelectedTag] = useState<string | null>(ALL_TAGS);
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

  const Filter = (
    <TagFilter tags={Tags} selected={SelectedTag} counts={TagCounts} onSelect={SetSelectedTag} />
  );

  if (!Clients.length) {
    return (
      <View style={Styles.Screen}>
        {Filter}
        <ScrollView
          contentContainerStyle={Styles.Content}
          contentInsetAdjustmentBehavior="automatic"
        >
          <EmptyState
            title={stale ? 'Not connected' : 'No clients yet'}
            body={
              stale
                ? 'The connection dropped before any state arrived.'
                : 'This workspace has no clients, monitoring targets or terminals set up yet.'
            }
          />
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={Styles.Screen}>
      {Filter}
      <ScrollView
        contentContainerStyle={Styles.Content}
        // See ScrollScreen: the iOS chrome is transparent over a blur, so the
        // list insets itself rather than starting under the header.
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustsScrollIndicatorInsets
      >
        {Sections.length === 0 ? (
          <EmptyState
            title="Nothing in this tag"
            body="No client currently falls under the selected tag. Choose All to see the whole workspace."
          />
        ) : (
          Sections.map((Section_) =>
            Phone ? (
              <PhoneGroup key={Section_.key} section={Section_} />
            ) : (
              <TabletGroup key={Section_.key} section={Section_} />
            )
          )
        )}
      </ScrollView>
    </View>
  );
}

/** Status roll-up for a section, or null for the ungrouped catch-all. */
function useSectionStatus(section: Section) {
  const Controller = Session.getController();
  // A group is only healthy when every member is up — the SDK owns that
  // precedence so the phone and the desk agree on the colour.
  return section.slug ? (Controller?.getGroupStatus(section.slug) ?? 'OFFLINE') : null;
}

function OpenClient(client: ClientView) {
  router.push(`/(connected)/client/${encodeURIComponent(client.Slug || client.UUID)}`);
}

/**
 * Phone: a horizontal header above a stack of compact rows.
 *
 * The Web UI de-rotates its group rail into exactly this on a narrow screen — a
 * vertical label beside a single-column list wastes the width the list needs
 * most.
 */
function PhoneGroup({ section }: { section: Section }) {
  const Status = useSectionStatus(section);

  return (
    <View style={Styles.PhoneSection}>
      <View style={Styles.PhoneHeader}>
        {Status ? <StatusDot status={Status} /> : null}
        <Text style={Styles.PhoneHeaderText} numberOfLines={1}>
          {section.title}
        </Text>
        <Text style={Styles.PhoneHeaderCount}>
          {section.members.length}
          {Status ? ` · ${StatusLabel[Status]}` : ''}
        </Text>
      </View>

      <View style={Styles.PhoneRows}>
        {section.members.map((Client) => (
          <CompactStatusRow
            key={Client.UUID}
            client={Client}
            status={DeriveClientStatus(Client)}
            onPress={() => OpenClient(Client)}
          />
        ))}
      </View>
    </View>
  );
}

/** Tablet and above: the desktop layout, vertical rail and all. */
function TabletGroup({ section }: { section: Section }) {
  const Status = useSectionStatus(section);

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
      <View style={Styles.GroupLabel}>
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
      </View>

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
              onPress={() => OpenClient(Client)}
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
    padding: Spacing.Medium,
    gap: Spacing.Medium,
    paddingBottom: Spacing.XLarge * 2,
  },

  // --- Phone ---------------------------------------------------------------
  PhoneSection: {
    gap: Spacing.Small,
  },
  PhoneHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
    backgroundColor: Colours.SurfaceRaised,
    borderRadius: Radius.Small,
    paddingHorizontal: Spacing.Medium,
    paddingVertical: Spacing.Small,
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
  },
  GroupLabel: {
    width: GroupLabelWidth,
    borderRadius: Radius.Small,
    backgroundColor: Colours.SurfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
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
