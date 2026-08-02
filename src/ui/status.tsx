// The client tile.
//
// A deliberate reproduction of the ShowTrak Web UI's tile (see PLAN.md §8.8),
// because the operator has already learned where everything on it lives. Same
// content in the same order — hostname + version, nickname, status, IP — and the
// same three live states in the bottom strip:
//
//   ONLINE   two bars, CPU over RAM
//   DEGRADED the reason, not just the word
//   OFFLINE  how long it has been down, counting
//
// The fill colours come from the SDK, which mirrors the exact rgba() values the
// desktop paints. They assume a dark surface behind them — they are alpha
// blended over the desktop's near-black — which is why the tile sits on the
// indigo gradient rather than on white.

import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { STATUS_COLOURS, type ClientStatus, type ClientView } from '@showtrak/server-sdk';

import { Colours, CompactRow, FontSize, Radius, Spacing, Tile } from './theme';

/** Human wording for a status. Short enough to read at a glance, in the dark. */
export const StatusLabel: Record<ClientStatus, string> = {
  ONLINE: 'Online',
  DEGRADED: 'Degraded',
  OFFLINE: 'Offline',
  IDLE: 'Unassigned',
};

/** What each entity kind is, for the operator who did not set the workspace up. */
export const TypeLabel: Record<string, string> = {
  client: 'Client',
  monitor: 'Monitor',
  dummy: 'Dummy',
  freekiosk: 'Kiosk',
};

// The rgba() tile fills are too transparent to read as a small dot, so the dot
// uses a solid equivalent. Same hue; no second source of truth for WHICH hue.
function SolidFor(status: ClientStatus): string {
  switch (status) {
    case 'ONLINE':
      return '#2ecc71';
    case 'DEGRADED':
      return '#e67e22';
    case 'OFFLINE':
      return '#e74c3c';
    default:
      return '#7f8c8d';
  }
}

export function StatusDot({ status }: { status: ClientStatus }) {
  return <View style={[Styles.Dot, { backgroundColor: SolidFor(status) }]} />;
}

/** `HH:MM:SS` since a timestamp, as the Web UI's offline counter renders it. */
function ElapsedSince(at: number, now: number): string {
  const Seconds = Math.max(0, Math.floor((now - at) / 1000));
  const Pad = (Value: number) => String(Value).padStart(2, '0');
  return `${Pad(Math.floor(Seconds / 3600))}:${Pad(Math.floor((Seconds % 3600) / 60))}:${Pad(
    Seconds % 60
  )}`;
}

/**
 * The offline counter, ticking once a second.
 *
 * It ticks because the question the operator is asking is "has this only just
 * dropped, or has it been down since before I got here" — and a frozen number
 * cannot answer that. Only mounted for offline tiles, so a healthy workspace
 * runs no timers at all.
 */
function OfflineCounter({ since }: { since: number }) {
  const [Now, SetNow] = useState(() => Date.now());

  useEffect(() => {
    const Timer = setInterval(() => SetNow(Date.now()), 1000);
    return () => clearInterval(Timer);
  }, []);

  return (
    <View style={Styles.OfflineRow}>
      <Text style={Styles.StatusStripText}>Offline</Text>
      <Text style={Styles.OfflineBadge}>{ElapsedSince(since, Now)}</Text>
    </View>
  );
}

/** A CPU or RAM bar. White on translucent, exactly as the Web UI draws them. */
function VitalBar({ label, percent }: { label: string; percent: number }) {
  const Clamped = Math.max(0, Math.min(100, percent));
  return (
    <View style={Styles.BarRow}>
      <Text style={Styles.BarLabel}>{label}</Text>
      <View style={Styles.BarTrack}>
        <View style={[Styles.BarFill, { width: `${Clamped}%` }]} />
      </View>
    </View>
  );
}

export function StatusTile({
  client,
  status,
  selected = false,
  showSelection = false,
  onPress,
  onLongPress,
}: {
  client: ClientView;
  status: ClientStatus;
  selected?: boolean;
  /** Whether the workspace is in selection mode at all. */
  showSelection?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
}) {
  const Label =
    (client.Nickname || '').trim() || (client.Hostname || '').trim() || client.Slug || '';
  // The Web UI's top line: hostname and agent version, or the entity kind for
  // the projected types that have neither.
  const TopLine =
    String(client.Type) === 'client'
      ? [client.Hostname, client.VersionLabel].filter(Boolean).join(' · ') ||
        TypeLabel[String(client.Type)]
      : TypeLabel[String(client.Type)] || String(client.Type);

  // RAM arrives as a STRING (the client sends it through toFixed(2)). Reading it
  // as a number without coercing renders an empty bar rather than throwing,
  // which is the kind of failure that ships unnoticed.
  const Cpu = client.Vitals?.CPU?.UsagePercentage;
  const Ram = Number(client.Vitals?.Ram?.UsagePercentage);
  const Warning = (client.DegradedWarnings || [])[0];

  return (
    <Pressable
      accessibilityRole={showSelection ? 'checkbox' : 'button'}
      accessibilityLabel={`${Label}, ${StatusLabel[status]}`}
      accessibilityState={showSelection ? { checked: selected } : undefined}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        Styles.Tile,
        { backgroundColor: STATUS_COLOURS[status] },
        client.Identifying && Styles.TileIdentifying,
        selected && Styles.TileSelected,
        pressed && Styles.TilePressed,
      ]}
    >
      {/* The desktop marks a selected tile with a border. A phone needs more
          than that — a thumb covers the tile it is choosing — so a tick sits in
          the corner as well, and only while selecting. */}
      {showSelection ? (
        <View style={[Styles.Tick, selected && Styles.TickOn]}>
          {selected ? <Text style={Styles.TickMark}>✓</Text> : null}
        </View>
      ) : null}

      <Text style={Styles.TopLine} numberOfLines={1}>
        {TopLine}
      </Text>

      <Text style={Styles.Name} numberOfLines={1}>
        {Label}
      </Text>

      <Text style={Styles.Address} numberOfLines={1}>
        {client.IP || (String(client.Type) === 'client' ? 'Unknown IP' : (client.Slug ?? ''))}
      </Text>

      <View style={Styles.StatusStrip}>
        {client.Identifying ? (
          <Text style={[Styles.StatusStripText, Styles.Identifying]}>Identifying…</Text>
        ) : status === 'ONLINE' && (Cpu !== undefined || Number.isFinite(Ram)) ? (
          <View style={Styles.Bars}>
            <VitalBar label="CPU" percent={Cpu ?? 0} />
            <VitalBar label="RAM" percent={Number.isFinite(Ram) ? Ram : 0} />
          </View>
        ) : status === 'DEGRADED' ? (
          // The reason, not the word. "Degraded" alone sends the operator to the
          // desk to find out what is actually wrong.
          <Text style={[Styles.StatusStripText, Styles.WarningText]} numberOfLines={1}>
            {Warning || 'Degraded'}
          </Text>
        ) : status === 'IDLE' ? (
          <Text style={Styles.StatusStripText}>Unassigned</Text>
        ) : client.LastSeen ? (
          <OfflineCounter since={client.LastSeen} />
        ) : (
          <Text style={Styles.StatusStripText}>{StatusLabel[status]}</Text>
        )}
      </View>
    </Pressable>
  );
}

/**
 * The phone row — the Web UI's compact tile.
 *
 * Full width, one per line, name on the left and state on the right. The Web UI
 * switches to this below 768px and hides the hostname, IP and vitals with it:
 * on a narrow screen a column of 100pt cards means scrolling past four machines
 * to see the fifth, and the question being asked on a phone is "is anything
 * wrong", not "what is the RAM figure on stage-left".
 *
 * The detail is one tap away rather than gone.
 */
export function CompactStatusRow({
  client,
  status,
  selected = false,
  showSelection = false,
  onPress,
  onLongPress,
}: {
  client: ClientView;
  status: ClientStatus;
  selected?: boolean;
  showSelection?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
}) {
  const Label =
    (client.Nickname || '').trim() || (client.Hostname || '').trim() || client.Slug || '';
  const Warning = (client.DegradedWarnings || [])[0];

  return (
    <Pressable
      accessibilityRole={showSelection ? 'checkbox' : 'button'}
      accessibilityLabel={`${Label}, ${StatusLabel[status]}`}
      accessibilityState={showSelection ? { checked: selected } : undefined}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        Styles.Row,
        { backgroundColor: STATUS_COLOURS[status] },
        client.Identifying && Styles.TileIdentifying,
        selected && Styles.TileSelected,
        pressed && Styles.TilePressed,
      ]}
    >
      <View style={Styles.RowLeft}>
        {/* The dot gives way to the tick while selecting: on a compact row the
            status is already carried by the fill colour, and two circles side by
            side would be two things to interpret at a glance instead of one. */}
        {showSelection ? (
          <View style={[Styles.Tick, Styles.TickInline, selected && Styles.TickOn]}>
            {selected ? <Text style={Styles.TickMark}>✓</Text> : null}
          </View>
        ) : (
          <StatusDot status={status} />
        )}
        <Text style={Styles.RowName} numberOfLines={1}>
          {Label}
        </Text>
      </View>

      {client.Identifying ? (
        <Text style={[Styles.RowState, Styles.Identifying]}>Identifying…</Text>
      ) : status === 'DEGRADED' ? (
        // Still the reason rather than the word, truncated — it is the only
        // thing on this row that says what to go and do.
        <Text style={[Styles.RowState, Styles.WarningText]} numberOfLines={1}>
          {Warning || 'Degraded'}
        </Text>
      ) : status === 'OFFLINE' && client.LastSeen ? (
        <OfflineCounter since={client.LastSeen} />
      ) : (
        <Text style={Styles.RowState}>{StatusLabel[status]}</Text>
      )}
    </Pressable>
  );
}

const Styles = StyleSheet.create({
  Row: {
    minHeight: CompactRow.Height,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.Small,
    borderRadius: Radius.Small,
    borderWidth: 1,
    borderColor: Colours.Border,
    paddingHorizontal: Spacing.Medium,
  },
  RowLeft: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
  },
  RowName: {
    flexShrink: 1,
    color: Colours.Text,
    fontSize: FontSize.Body,
    fontWeight: '700',
  },
  RowState: {
    flexShrink: 0,
    color: Colours.Text,
    fontSize: FontSize.Caption,
  },
  Dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  Tile: {
    // Fixed, from the Web UI's --tile-expanded-*. Uniform tiles are scannable;
    // stretchy ones are not, and this is the size the operator already knows.
    width: Tile.Width,
    height: Tile.Height,
    borderRadius: Radius.Medium,
    borderWidth: 1,
    borderColor: Colours.Border,
    paddingHorizontal: Spacing.Small,
    paddingTop: Spacing.Tight + 2,
    paddingBottom: Spacing.Tight,
    justifyContent: 'space-between',
  },
  // A client being identified is flashing an overlay on its own screen right
  // now. The tile has to make it obvious which one you started, or the operator
  // walks the rack looking for the wrong machine.
  TileIdentifying: {
    borderColor: Colours.Accent,
    borderWidth: 2,
  },
  // The desktop's `.SELECTED` tile: a bright border, on top of whatever status
  // colour the fill is already carrying.
  TileSelected: {
    borderColor: Colours.Text,
    borderWidth: 2,
  },
  TilePressed: {
    opacity: 0.72,
  },
  Tick: {
    position: 'absolute',
    top: Spacing.Small,
    right: Spacing.Small,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: Colours.Text,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // On a compact row the tick takes the status dot's place in the flow rather
  // than floating over content there is no room to float over.
  TickInline: {
    position: 'relative',
    top: 0,
    right: 0,
  },
  TickOn: {
    backgroundColor: Colours.Accent,
    borderColor: Colours.Accent,
  },
  TickMark: {
    color: Colours.AccentText,
    fontSize: 12,
    fontWeight: '900',
    lineHeight: 14,
  },
  TopLine: {
    color: Colours.TextMuted,
    fontSize: Tile.HostnameFontSize,
  },
  Name: {
    color: Colours.Text,
    fontSize: Tile.NameFontSize,
    fontWeight: '700',
  },
  Address: {
    color: Colours.TextMuted,
    fontSize: Tile.HostnameFontSize,
  },
  StatusStrip: {
    height: Tile.StatusHeight,
    justifyContent: 'center',
  },
  StatusStripText: {
    color: Colours.Text,
    fontSize: FontSize.Caption,
  },
  Identifying: {
    color: Colours.Accent,
    fontWeight: '700',
  },
  WarningText: {
    color: Colours.Warning,
    fontWeight: '600',
  },
  OfflineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
  },
  OfflineBadge: {
    color: Colours.Text,
    fontSize: FontSize.Caption,
    fontVariant: ['tabular-nums'],
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    borderRadius: Radius.Small,
    paddingHorizontal: Spacing.Tight + 2,
    overflow: 'hidden',
  },
  Bars: {
    gap: 3,
  },
  BarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
  },
  BarLabel: {
    color: Colours.TextMuted,
    fontSize: 9,
    fontWeight: '700',
    width: 24,
  },
  BarTrack: {
    flex: 1,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    overflow: 'hidden',
  },
  BarFill: {
    height: '100%',
    backgroundColor: Colours.Text,
  },
});
