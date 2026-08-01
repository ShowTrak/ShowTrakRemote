// Status timelines.
//
// The desktop draws a client's recent history as a row of coloured blocks above
// its info panel — one block per sample, green/orange/red for online, degraded
// and offline. It is the fastest way to answer the question a status colour
// cannot: has this been solid all evening, or has it been flapping?
//
// Reproduced here for the same reason, and with the same colours (from the SDK,
// so the phone and the desk agree). Newest on the RIGHT, matching the desktop —
// time reads left to right, and reversing it on the phone would make the two
// views disagree about which end is "now".

import { StyleSheet, Text, View } from 'react-native';
import type { HistorySample } from '@showtrak/server-sdk';

import { Colours, FontSize, Radius, Spacing } from './theme';

/** Solid colours for a timeline block. The desktop's --status-graph-* set. */
const BLOCK_COLOURS = {
  Online: 'rgba(38, 214, 44, 0.98)',
  Degraded: 'rgba(255, 149, 0, 0.98)',
  Offline: 'rgba(224, 36, 36, 0.98)',
  Unknown: 'rgba(120, 126, 134, 0.9)',
} as const;

function ColourFor(sample: HistorySample): string {
  if (!sample.online) return BLOCK_COLOURS.Offline;
  if (sample.degraded) return BLOCK_COLOURS.Degraded;
  return BLOCK_COLOURS.Online;
}

/**
 * A row of blocks, oldest to newest.
 *
 * Capped at the most recent `limit`: a long-running server accumulates
 * thousands of samples, and a strip of 2000 one-pixel slivers on a phone is a
 * smear rather than information.
 */
export function StatusTimeline({
  samples,
  limit = 60,
}: {
  samples: HistorySample[];
  limit?: number;
}) {
  const Recent = samples.slice(-limit);

  if (!Recent.length) {
    return <Text style={Styles.Empty}>No history recorded yet.</Text>;
  }

  const First = Recent[0];
  const Last = Recent[Recent.length - 1];

  return (
    <View style={Styles.Wrapper}>
      <View style={Styles.Track}>
        {Recent.map((Sample, Index) => (
          <View
            key={`${Sample.ts}-${Index}`}
            style={[Styles.Block, { backgroundColor: ColourFor(Sample) }]}
          />
        ))}
      </View>
      <View style={Styles.Axis}>
        <Text style={Styles.AxisLabel}>{First ? Clock(First.ts) : ''}</Text>
        <Text style={Styles.AxisLabel}>{Last ? 'now' : ''}</Text>
      </View>
    </View>
  );
}

/**
 * One named series with its own timeline — an application, USB device or
 * display. The name carries the identity; the strip carries the story.
 */
export function NamedTimeline({
  name,
  samples,
  subtitle,
}: {
  name: string;
  samples: HistorySample[];
  subtitle?: string;
}) {
  const Present = samples.length ? samples[samples.length - 1]?.online : false;
  return (
    <View style={Styles.Series}>
      <View style={Styles.SeriesHeader}>
        <View
          style={[
            Styles.Marker,
            { backgroundColor: Present ? BLOCK_COLOURS.Online : BLOCK_COLOURS.Offline },
          ]}
        />
        <Text style={Styles.SeriesName} numberOfLines={1}>
          {name}
        </Text>
        <Text style={Styles.SeriesState}>{Present ? 'Connected' : 'Missing'}</Text>
      </View>
      {subtitle ? <Text style={Styles.SeriesSubtitle}>{subtitle}</Text> : null}
      <StatusTimeline samples={samples} limit={40} />
    </View>
  );
}

function Clock(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

const Styles = StyleSheet.create({
  Wrapper: {
    gap: 3,
  },
  Track: {
    flexDirection: 'row',
    gap: 1,
    height: 22,
    borderRadius: Radius.Small,
    overflow: 'hidden',
  },
  Block: {
    // Equal weight per sample: the strip is a sequence, not a time axis, and the
    // desktop draws it the same way. Uneven widths would imply a precision the
    // sampling interval does not have.
    flex: 1,
  },
  Axis: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  AxisLabel: {
    color: Colours.TextFaint,
    fontSize: 10,
  },
  Empty: {
    color: Colours.TextFaint,
    fontSize: FontSize.Caption,
  },
  Series: {
    gap: Spacing.Tight,
  },
  SeriesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
  },
  Marker: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  SeriesName: {
    flex: 1,
    color: Colours.Text,
    fontSize: FontSize.Caption,
    fontWeight: '600',
  },
  SeriesState: {
    color: Colours.TextMuted,
    fontSize: 10,
  },
  SeriesSubtitle: {
    color: Colours.TextFaint,
    fontSize: 10,
  },
});
