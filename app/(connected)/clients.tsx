// The workspace — the screen this app exists for.
//
// Laid out the way the ShowTrak Web UI lays it out: clients grouped under their
// group, each group introduced by a vertical label bar down its left edge (see
// PLAN.md §8.8). A flat list of every entity would be easier to build and would
// throw away the structure the operator built the workspace around — the groups
// ARE how they think about the rig.
//
// Every entity the server projects as a client appears here: real clients,
// monitoring targets, dummy clients and FreeKiosk terminals. They share one slug
// namespace and one status model, so treating them uniformly is not a
// simplification — it is what the server actually does.

import { useMemo, useState } from 'react';
import { router } from 'expo-router';
import { LayoutChangeEvent, ScrollView, StyleSheet, Text, View } from 'react-native';
import { DeriveClientStatus } from '@showtrak/server-sdk';

import { BuildSections, type Section } from '../../src/lib/sections';
import { useClients, useGroups, useSession } from '../../src/state/hooks';
import { Session } from '../../src/state/session';
import { EmptyState } from '../../src/ui/components';
import { StatusDot, StatusTile, StatusLabel } from '../../src/ui/status';
import { Colours, FontSize, GroupLabelWidth, Radius, Spacing } from '../../src/ui/theme';

export default function ClientsScreen() {
  const Clients = useClients();
  const Groups = useGroups();
  const { stale } = useSession();

  const Sections = useMemo(() => BuildSections(Clients, Groups), [Clients, Groups]);

  if (!Clients.length) {
    return (
      <ScrollView style={Styles.Screen} contentContainerStyle={Styles.Content}>
        <EmptyState
          title={stale ? 'Not connected' : 'No clients yet'}
          body={
            stale
              ? 'The connection dropped before any state arrived.'
              : 'This workspace has no clients, monitoring targets or terminals set up yet.'
          }
        />
      </ScrollView>
    );
  }

  return (
    <ScrollView style={Styles.Screen} contentContainerStyle={Styles.Content}>
      {Sections.map((Section_) => (
        <GroupSection key={Section_.key} section={Section_} />
      ))}
    </ScrollView>
  );
}

function GroupSection({ section }: { section: Section }) {
  const Controller = Session.getController();
  // A group is only healthy when every member is up — the SDK owns that
  // precedence so the phone and the desk agree on the colour.
  const Status = section.slug ? (Controller?.getGroupStatus(section.slug) ?? 'OFFLINE') : null;

  // A rotated view keeps its ORIGINAL box for layout: its width becomes the
  // vertical extent on screen. There is no way to say "as tall as my parent"
  // for that, so the section's measured height is fed back in — otherwise a long
  // group name on a one-row group runs past the bar and over the group below,
  // which is exactly what the first attempt did.
  const [BarHeight, SetBarHeight] = useState(0);
  const Measure = (Event: LayoutChangeEvent) => {
    const Height = Math.round(Event.nativeEvent.layout.height);
    if (Height !== BarHeight) SetBarHeight(Height);
  };

  return (
    <View style={Styles.Section}>
      {/* The vertical label bar. Unmistakably ShowTrak, and it costs 30pt. */}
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
              onPress={() =>
                router.push(`/(connected)/client/${encodeURIComponent(Client.Slug || Client.UUID)}`)
              }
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
