// Status timelines: a row of blocks covering the past hour, one per minute, as
// the desktop's Client Info modal draws them.
//
// The strip covers a fixed hour (see ../lib/timeline), so a block sits at the
// same position on the phone as on the desk. Colours are the palette's status
// colours, so a block, a dot and a row's wording always agree.

import { StyleSheet, Text, View } from 'react-native';

import type { BlockState, StatusBlock } from '../lib/timeline';
import { FontSize, Radius, Spacing, useTheme } from './theme';

/** A row of blocks covering the past hour. */
export function StatusTimeline({ blocks }: { blocks: StatusBlock[] }) {
  const T = useTheme();
  if (!blocks.length) {
    return <Text style={[Styles.Empty, { color: T.TextMuted }]}>No history recorded yet.</Text>;
  }

  return (
    <View
      style={[Styles.Track, { backgroundColor: T.Track }]}
      accessibilityRole="image"
      accessibilityLabel="Status over the past hour"
    >
      {blocks.map((Block) => (
        <View
          key={Block.start}
          style={[Styles.Block, { backgroundColor: T.Status[Block.state] }]}
        />
      ))}
    </View>
  );
}

/**
 * One timeline with its heading: what it is, and the state it is in NOW.
 *
 * The current state sits beside the strip because it is the one thing the
 * strip cannot say: sixty green blocks and a red label means "solid all hour,
 * and it has just gone".
 */
export function TimelineSection({
  state,
  name,
  sub,
  statusText,
  blocks,
}: {
  state: BlockState;
  name: string;
  sub?: string;
  statusText?: string;
  blocks: StatusBlock[];
}) {
  const T = useTheme();
  return (
    <View style={Styles.Section}>
      <View style={Styles.Heading}>
        <View style={[Styles.Dot, { backgroundColor: T.Status[state] }]} />
        <View style={Styles.HeadingBody}>
          <Text style={[Styles.Name, { color: T.Text }]} numberOfLines={1}>
            {name}
          </Text>
          {sub ? (
            <Text style={[Styles.Sub, { color: T.TextMuted }]} numberOfLines={1}>
              {sub}
            </Text>
          ) : null}
        </View>
        {statusText ? (
          <Text style={[Styles.State, { color: T.Status[state] }]} numberOfLines={1}>
            {statusText}
          </Text>
        ) : null}
      </View>
      <StatusTimeline blocks={blocks} />
    </View>
  );
}

/**
 * The key under the heading.
 *
 * Worth the line it costs: grey is the one colour whose meaning is not
 * guessable, and a grey block means "nothing was recorded" - a claim an operator
 * will otherwise read as an outage.
 */
export function TimelineLegend() {
  const T = useTheme();
  return (
    <View style={Styles.Legend}>
      {(['ONLINE', 'DEGRADED', 'OFFLINE', 'IDLE'] as const).map((State) => (
        <View key={State} style={Styles.LegendItem}>
          <View style={[Styles.LegendDot, { backgroundColor: T.Status[State] }]} />
          <Text style={[Styles.LegendLabel, { color: T.TextMuted }]}>
            {State === 'IDLE' ? 'No data' : State.charAt(0) + State.slice(1).toLowerCase()}
          </Text>
        </View>
      ))}
    </View>
  );
}

const Styles = StyleSheet.create({
  Track: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 2,
    height: 28,
    borderRadius: Radius.Small,
    padding: 2,
  },
  Block: {
    // Equal weight per block, not per sample: the window is fixed, so every
    // block is the same minute's worth of time whether it holds one sample or
    // thirty.
    flex: 1,
    minWidth: 0,
    borderRadius: 2,
  },
  Empty: {
    fontSize: FontSize.Small,
    textAlign: 'center',
    paddingVertical: Spacing.Small,
  },
  Section: {
    gap: Spacing.Small,
  },
  Heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
  },
  Dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  HeadingBody: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Spacing.Small,
  },
  Name: {
    flexShrink: 1,
    fontSize: FontSize.Body,
    fontWeight: '600',
  },
  Sub: {
    flexShrink: 1,
    fontSize: FontSize.Small,
  },
  State: {
    flexShrink: 0,
    maxWidth: 140,
    fontSize: FontSize.Small,
    fontWeight: '700',
  },
  Legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.Medium,
  },
  LegendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Tight + 1,
  },
  LegendDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  LegendLabel: {
    fontSize: FontSize.Caption,
  },
});
