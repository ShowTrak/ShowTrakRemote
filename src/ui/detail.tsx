// The client panel's building blocks, as rows inside a ListCard.
//
// The desktop's Client Info modal has three repeated shapes, and the phone keeps
// all three so the panel carries the same information in the same order - only
// drawn in the Portal app's list language:
//
//   InfoRow   a labelled read-only value (the modal's .form-floating input)
//   ItemRow   one USB device, display, interface or application
//   Meter     a usage bar with its figure
//
// Everything here is read-only, like the modal it mirrors.

import { StyleSheet, Text, View } from 'react-native';

import { FontSize, MinTouchTarget, Spacing, useTheme } from './theme';

function Divider({ last }: { last: boolean }) {
  const T = useTheme();
  return last ? null : (
    <View style={[Styles.Divider, { backgroundColor: T.Border }]} importantForAccessibility="no" />
  );
}

/**
 * A labelled value. Label above, value below, rather than label-left
 * value-right: the values here are hostnames, UUIDs and MAC lists that a
 * right-aligned column truncates into uselessness on a narrow screen.
 *
 * Selectable, because half of why anyone opens this panel is to copy an address
 * into something else.
 */
export function InfoRow({
  label,
  value,
  last = false,
}: {
  label: string;
  value?: string | null;
  last?: boolean;
}) {
  const T = useTheme();
  // Omitted rather than blank: a row reading "MAC address -" on an entity that
  // never had one is a question, not information.
  if (!value) return null;
  return (
    <>
      <View style={Styles.Info}>
        <Text style={[Styles.InfoLabel, { color: T.TextMuted }]}>{label}</Text>
        <Text style={[Styles.InfoValue, { color: T.Text }]} selectable>
          {value}
        </Text>
      </View>
      <Divider last={last} />
    </>
  );
}

/** One inventory row: a title, an optional subtitle, and an optional state. */
export function ItemRow({
  title,
  subtitle,
  state,
  tone,
  last = false,
}: {
  title: string;
  subtitle?: string | null;
  state?: string | null;
  tone?: 'ok' | 'warn' | 'bad';
  last?: boolean;
}) {
  const T = useTheme();
  const ToneColour =
    tone === 'bad'
      ? T.Status.OFFLINE
      : tone === 'warn'
        ? T.Status.DEGRADED
        : tone === 'ok'
          ? T.Status.ONLINE
          : T.TextMuted;
  return (
    <>
      <View style={Styles.Item}>
        <View style={Styles.ItemBody}>
          <Text style={[Styles.ItemTitle, { color: T.Text }]} numberOfLines={2}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={[Styles.ItemSub, { color: T.TextMuted }]} numberOfLines={4} selectable>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {state ? <Text style={[Styles.ItemState, { color: ToneColour }]}>{state}</Text> : null}
      </View>
      <Divider last={last} />
    </>
  );
}

/** A usage meter: label and figure above, a bar below. */
export function Meter({
  label,
  value,
  percent,
  last = false,
}: {
  label: string;
  value: string;
  percent: number;
  last?: boolean;
}) {
  const T = useTheme();
  const Clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  // Past 90% a bar is a warning, not a figure; it says so in colour.
  const Fill = Clamped >= 90 ? T.Status.OFFLINE : Clamped >= 75 ? T.Status.DEGRADED : T.Accent;
  return (
    <>
      <View style={Styles.Meter}>
        <View style={Styles.MeterRow}>
          <Text style={[Styles.MeterLabel, { color: T.Text }]}>{label}</Text>
          <Text style={[Styles.MeterValue, { color: T.TextMuted }]}>{value}</Text>
        </View>
        <View style={[Styles.MeterTrack, { backgroundColor: T.Track }]}>
          <View style={[Styles.MeterFill, { width: `${Clamped}%`, backgroundColor: Fill }]} />
        </View>
      </View>
      <Divider last={last} />
    </>
  );
}

const Styles = StyleSheet.create({
  Divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: Spacing.Large,
  },
  Info: {
    paddingHorizontal: Spacing.Large,
    paddingVertical: Spacing.Medium - 2,
    gap: 2,
  },
  InfoLabel: {
    fontSize: FontSize.Caption,
    fontWeight: '600',
  },
  InfoValue: {
    fontSize: FontSize.Body,
  },
  Item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Medium,
    minHeight: MinTouchTarget,
    paddingHorizontal: Spacing.Large,
    paddingVertical: Spacing.Medium - 2,
  },
  ItemBody: {
    flex: 1,
    gap: 2,
  },
  ItemTitle: {
    fontSize: FontSize.Body,
    fontWeight: '600',
  },
  ItemSub: {
    fontSize: FontSize.Small,
  },
  ItemState: {
    flexShrink: 0,
    fontSize: FontSize.Small,
    fontWeight: '700',
  },
  Meter: {
    paddingHorizontal: Spacing.Large,
    paddingVertical: Spacing.Medium,
    gap: Spacing.Small,
  },
  MeterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: Spacing.Small,
  },
  MeterLabel: {
    fontSize: FontSize.Body,
    fontWeight: '600',
  },
  MeterValue: {
    fontSize: FontSize.Small,
    fontVariant: ['tabular-nums'],
  },
  MeterTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  MeterFill: {
    height: '100%',
    borderRadius: 3,
  },
});
