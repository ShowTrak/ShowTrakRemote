// Status timelines, as the desktop's Client Info modal draws them.
//
// Every number here is lifted from ShowTrakServer's stylesheet rather than
// chosen, and the ones that came from there are marked with their selector. The
// point of the exercise is that an operator glancing between the desk and their
// phone sees the same object, not a phone-flavoured interpretation of it:
//
//   .status-timeline        28px tall, 2px gaps, 6px radius, 2px pad, dark track
//   .status-timeline-block  2px radius, equal width, --status-graph-* fill
//   .monitor-status-card    a heading row with an accent bar carrying the state
//
// The strip covers a fixed hour (see ../lib/timeline), so a block sits at the
// same position on both screens.

import { StyleSheet, Text, View } from 'react-native';

import type { BlockState, StatusBlock } from '../lib/timeline';
import { Colours, FontSize, Radius, Spacing } from './theme';

/**
 * The desktop's `--status-graph-*` palette, verbatim.
 *
 * Solid rather than the translucent tile fills: these blocks are 4pt wide and a
 * washed-out one is unreadable at that size, which is why the desktop keeps two
 * palettes too.
 */
export const BLOCK_COLOURS: Record<BlockState, string> = {
  ONLINE: 'rgba(38, 214, 44, 0.98)', // --status-graph-online
  DEGRADED: 'rgba(255, 149, 0, 0.98)', // --status-graph-degraded
  OFFLINE: 'rgba(224, 36, 36, 0.98)', // --status-graph-offline
  IDLE: 'rgba(120, 126, 134, 0.9)', // --status-graph-idle
};

/** A row of blocks covering the past hour. */
export function StatusTimeline({ blocks }: { blocks: StatusBlock[] }) {
  if (!blocks.length) {
    return <Text style={Styles.Empty}>No history recorded yet.</Text>;
  }

  return (
    <View
      style={Styles.Track}
      accessibilityRole="image"
      accessibilityLabel="Status over the past hour"
    >
      {blocks.map((Block) => (
        <View
          key={Block.start}
          style={[Styles.Block, { backgroundColor: BLOCK_COLOURS[Block.state] }]}
        />
      ))}
    </View>
  );
}

/**
 * The heading above a timeline — the desktop's `.monitor-status-card`.
 *
 * The accent bar down its left edge carries the CURRENT state, which is the one
 * thing the strip beneath cannot say: sixty green blocks and a red bar means
 * "solid all hour, and it has just gone". Reading those two together is the
 * whole reason the desktop puts them adjacent.
 */
export function StatusCard({
  state,
  name,
  sub,
  statusText,
  badge,
}: {
  state: BlockState;
  name: string;
  sub?: string;
  statusText?: string;
  badge?: string;
}) {
  return (
    <View style={Styles.Card}>
      <View style={[Styles.Accent, { backgroundColor: BLOCK_COLOURS[state] }]} />
      <View style={Styles.CardBody}>
        <Text style={Styles.CardTitle} numberOfLines={1}>
          {name}
        </Text>
        {sub ? (
          <Text style={Styles.CardSub} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      {badge ? <Text style={Styles.CardBadge}>{badge}</Text> : null}
      {statusText ? (
        <Text style={Styles.CardState} numberOfLines={1}>
          {statusText}
        </Text>
      ) : null}
    </View>
  );
}

/** A status card with its timeline directly beneath — `.monitor-history-section`. */
export function TimelineSection({
  state,
  name,
  sub,
  statusText,
  badge,
  blocks,
}: {
  state: BlockState;
  name: string;
  sub?: string;
  statusText?: string;
  badge?: string;
  blocks: StatusBlock[];
}) {
  return (
    <View style={Styles.Section}>
      <StatusCard state={state} name={name} sub={sub} statusText={statusText} badge={badge} />
      <StatusTimeline blocks={blocks} />
    </View>
  );
}

/**
 * The four-dot key under the section heading.
 *
 * Worth the two lines it costs: grey is the one colour whose meaning is not
 * guessable, and a grey block means "nothing was recorded" — a claim an operator
 * will otherwise read as an outage.
 */
export function TimelineLegend() {
  return (
    <View style={Styles.Legend}>
      {(['ONLINE', 'DEGRADED', 'OFFLINE', 'IDLE'] as const).map((State) => (
        <View key={State} style={Styles.LegendItem}>
          <View style={[Styles.LegendDot, { backgroundColor: BLOCK_COLOURS[State] }]} />
          <Text style={Styles.LegendLabel}>
            {State === 'IDLE' ? 'No data' : State.charAt(0) + State.slice(1).toLowerCase()}
          </Text>
        </View>
      ))}
    </View>
  );
}

const Styles = StyleSheet.create({
  // --- .status-timeline ------------------------------------------------------
  Track: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 2,
    height: 28,
    borderRadius: 6,
    padding: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  Block: {
    // Equal weight per block, not per sample: the window is fixed, so every
    // block is the same minute's worth of time whether it holds one sample or
    // thirty. Uneven widths would imply a precision the sampling does not have.
    flex: 1,
    minWidth: 0,
    borderRadius: 2,
  },
  Empty: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: FontSize.Caption,
    textAlign: 'center',
    paddingVertical: Spacing.Small,
  },

  // --- .monitor-history-section ----------------------------------------------
  Section: {
    gap: Spacing.Tight + 1, // 0.35rem
  },

  // --- .monitor-status-card --------------------------------------------------
  Card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
    borderRadius: 8,
    paddingVertical: 9, // 0.55rem
    paddingLeft: 14, // 0.85rem — leaves room for the accent bar
    paddingRight: 11, // 0.7rem
    backgroundColor: 'rgba(17, 14, 31, 0.55)',
  },
  Accent: {
    position: 'absolute',
    left: -3,
    top: 6,
    bottom: 6,
    width: 6,
    borderRadius: 999,
  },
  CardBody: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Spacing.Tight + 2, // 0.4rem
  },
  CardTitle: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.95)',
  },
  CardSub: {
    flexShrink: 1,
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.65)',
  },
  CardBadge: {
    fontSize: 10,
    color: 'rgba(255, 255, 255, 0.9)',
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: Radius.Small,
    paddingHorizontal: Spacing.Tight + 2,
    paddingVertical: 1,
    overflow: 'hidden',
  },
  CardState: {
    flexShrink: 0,
    maxWidth: 140,
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.92)',
  },

  // --- .monitor-history-legend -----------------------------------------------
  Legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.Medium,
  },
  LegendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Tight + 1, // 0.35rem
  },
  LegendDot: {
    width: 9,
    height: 9,
    borderRadius: 999,
  },
  LegendLabel: {
    color: Colours.TextMuted,
    fontSize: FontSize.Caption,
  },
});
