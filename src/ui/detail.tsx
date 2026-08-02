// The Client Info panel's building blocks.
//
// The desktop modal is built from four repeated shapes, and reproducing them
// here is what makes the phone screen read as the same panel rather than as a
// mobile summary of it. Each carries the selector it came from:
//
//   .bg-ghost-light  the section heading bar   rgba(255,255,255,0.1)
//   .bg-ghost        a row card                rgba(255,255,255,0.03)
//   .form-floating   a labelled read-only value
//   .progress        a 3px usage meter
//
// Everything here is read-only, like the modal it mirrors. Editing a client
// happens at the desk; this is the panel you open to find out what is wrong.

import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Colours, FontSize, Spacing } from './theme';

/** The `.bg-ghost-light` heading bar that introduces each section. */
export function PanelHeading({ children }: { children: ReactNode }) {
  return (
    <View style={Styles.Heading}>
      <Text style={Styles.HeadingText}>{children}</Text>
    </View>
  );
}

/** The `.bg-ghost` card each inventory row sits in. */
export function GhostCard({ children }: { children: ReactNode }) {
  return <View style={Styles.Ghost}>{children}</View>;
}

/**
 * One inventory row: a title, an optional subtitle, and an optional state.
 *
 * Used for USB devices, displays, interfaces and applications — the desktop
 * draws all four the same way, and so does this.
 */
export function GhostRow({
  title,
  subtitle,
  state,
  tone,
}: {
  title: string;
  subtitle?: string | null;
  state?: string | null;
  tone?: 'ok' | 'warn' | 'bad';
}) {
  return (
    <GhostCard>
      <View style={Styles.GhostHeader}>
        <Text style={Styles.GhostTitle} numberOfLines={2}>
          {title}
        </Text>
        {state ? (
          <Text
            style={[
              Styles.GhostState,
              tone === 'warn' && Styles.ToneWarn,
              tone === 'bad' && Styles.ToneBad,
              tone === 'ok' && Styles.ToneOk,
            ]}
          >
            {state}
          </Text>
        ) : null}
      </View>
      {subtitle ? (
        <Text style={Styles.GhostSub} numberOfLines={2} selectable>
          {subtitle}
        </Text>
      ) : null}
    </GhostCard>
  );
}

/**
 * A labelled value — the desktop's read-only `.form-floating` input.
 *
 * Label above, value below, rather than the phone convention of label-left
 * value-right. Two reasons: it matches the modal, and the values here are
 * hostnames, UUIDs and MAC lists that a right-aligned column truncates into
 * uselessness on a narrow screen.
 *
 * Selectable, because half of why anyone opens this panel is to copy an address
 * into something else. The desktop has a copy button per field; long-press to
 * select is the platform's own version of that.
 */
export function Field({ label, value }: { label: string; value?: string | null }) {
  // Omitted rather than blank: a row reading "MAC address —" on an entity that
  // never had one is a question, not information.
  if (!value) return null;
  return (
    <View style={Styles.Field}>
      <Text style={Styles.FieldLabel}>{label}</Text>
      <Text style={Styles.FieldValue} selectable>
        {value}
      </Text>
    </View>
  );
}

/** A CPU or RAM meter — the desktop's 3px `.progress` with its label row above. */
export function Meter({
  label,
  value,
  percent,
}: {
  label: string;
  value: string;
  percent: number;
}) {
  const Clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  return (
    <View style={Styles.Meter}>
      <View style={Styles.MeterRow}>
        <Text style={Styles.MeterLabel}>{label}</Text>
        <Text style={Styles.MeterValue}>{value}</Text>
      </View>
      <View style={Styles.MeterTrack}>
        <View style={[Styles.MeterFill, { width: `${Clamped}%` }]} />
      </View>
    </View>
  );
}

const Styles = StyleSheet.create({
  Heading: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)', // .bg-ghost-light
    borderRadius: 8, // .rounded-3
    padding: Spacing.Small, // .p-2
  },
  HeadingText: {
    color: Colours.Text,
    fontSize: 16, // h6
    fontWeight: '600',
  },
  Ghost: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)', // .bg-ghost
    borderRadius: 8,
    padding: Spacing.Small,
    gap: 2,
  },
  GhostHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
  },
  GhostTitle: {
    flex: 1,
    color: Colours.Text,
    fontSize: 16, // h6
    fontWeight: '600',
  },
  GhostState: {
    flexShrink: 0,
    color: Colours.TextMuted,
    fontSize: FontSize.Caption,
    fontWeight: '700',
  },
  ToneOk: {
    color: 'rgba(38, 214, 44, 0.98)',
  },
  ToneWarn: {
    color: 'rgba(255, 149, 0, 0.98)',
  },
  ToneBad: {
    color: 'rgba(224, 36, 36, 0.98)',
  },
  GhostSub: {
    color: Colours.TextMuted,
    fontSize: 10, // .text-sm
  },
  Field: {
    gap: 1,
  },
  FieldLabel: {
    color: Colours.TextFaint,
    fontSize: 11,
    fontWeight: '600',
  },
  FieldValue: {
    color: Colours.Text,
    fontSize: FontSize.Body,
  },
  Meter: {
    gap: Spacing.Tight + 1,
  },
  MeterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: Spacing.Small,
  },
  MeterLabel: {
    color: Colours.Text,
    fontSize: 10, // .text-sm
  },
  MeterValue: {
    color: Colours.Text,
    fontSize: 10,
    fontVariant: ['tabular-nums'],
  },
  MeterTrack: {
    height: 3, // .progress
    borderRadius: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    overflow: 'hidden',
  },
  MeterFill: {
    height: '100%',
    borderRadius: 5,
    backgroundColor: Colours.Text, // .bg-white
  },
});
