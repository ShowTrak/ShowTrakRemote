// How a client's state is drawn.
//
// The Portal app's list language - a card of rows, each with a leading mark, a
// title, a muted subtitle and a chevron - carrying ShowTrak Remote's own status
// colours. Status is a solid dot plus coloured wording rather than a tinted fill
// under the whole row: a fill only reads on one background, and a list of
// twenty filled rows shouts every state at once, where the operator wants the
// one red row to stand out from nineteen calm ones.
//
// Each row still answers the three questions the desk's tile does:
//
//   ONLINE   that it is up, and what it is (hostname and address)
//   DEGRADED the reason, not just the word
//   OFFLINE  how long it has been down, counting
//
// A client that is there but not let in (see lib/client-connection) is none of
// the three: it says Refused or Refusing where Offline would be, and why.

import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ClientStatus, ClientView } from '@showtrak/server-sdk';

import { BlockedReason, BlockedStatusWord } from '../lib/client-connection';
import { Badge } from './components';
import { FontSize, MinTouchTarget, Radius, Spacing, useTheme } from './theme';

/** Human wording for a status. Short enough to read at a glance, in the dark. */
export const StatusLabel: Record<ClientStatus, string> = {
  ONLINE: 'Online',
  DEGRADED: 'Degraded',
  OFFLINE: 'Offline',
  IDLE: 'Unassigned',
};

/**
 * The word for a client's state: its status, unless it is there but not let
 * in, which "Offline" would hide.
 */
export function StatusWord(client: ClientView, status: ClientStatus): string {
  return (status === 'OFFLINE' ? BlockedStatusWord(client) : null) || StatusLabel[status];
}

/** What each entity kind is, for the operator who did not set the workspace up. */
export const TypeLabel: Record<string, string> = {
  client: 'Client',
  monitor: 'Monitor',
  dummy: 'Dummy',
  freekiosk: 'Kiosk',
};

/** What an operator calls an entity: its nickname, then hostname, then slug. */
export function EntityLabel(client: ClientView): string {
  return (client.Nickname || '').trim() || (client.Hostname || '').trim() || client.Slug || '';
}

export function StatusDot({ status, size = 10 }: { status: ClientStatus; size?: number }) {
  const T = useTheme();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: T.Status[status],
      }}
    />
  );
}

export function StatusBadge({ status }: { status: ClientStatus }) {
  const T = useTheme();
  return <Badge color={T.Status[status]}>{StatusLabel[status].toUpperCase()}</Badge>;
}

/** The server's mode, read at a glance: green while live, orange while editable. */
export function ModePill({ mode, demo = false }: { mode: 'SHOW' | 'EDIT'; demo?: boolean }) {
  const T = useTheme();
  return (
    <View style={Styles.PillRow}>
      {demo ? <Badge color={T.TextMuted}>DEMO</Badge> : null}
      <Badge color={T.Mode[mode]} solid>
        {mode}
      </Badge>
    </View>
  );
}

/** `HH:MM:SS` since a timestamp, as the Web UI's offline counter renders it. */
export function ElapsedSince(at: number, now: number): string {
  const Seconds = Math.max(0, Math.floor((now - at) / 1000));
  const Pad = (Value: number) => String(Value).padStart(2, '0');
  return `${Pad(Math.floor(Seconds / 3600))}:${Pad(Math.floor((Seconds % 3600) / 60))}:${Pad(
    Seconds % 60
  )}`;
}

/**
 * Time since a timestamp, ticking once a second.
 *
 * It ticks because the question the operator is asking is "has this only just
 * dropped, or has it been down since before I got here", and a frozen number
 * cannot answer that. Only mounted for offline clients, so a healthy workspace
 * runs no timers at all.
 */
export function OfflineCounter({ since, color }: { since: number; color?: string }) {
  const T = useTheme();
  const [Now, SetNow] = useState(() => Date.now());

  useEffect(() => {
    const Timer = setInterval(() => SetNow(Date.now()), 1000);
    return () => clearInterval(Timer);
  }, []);

  return (
    <Text style={[Styles.Counter, { color: color || T.Status.OFFLINE }]}>
      {ElapsedSince(since, Now)}
    </Text>
  );
}

/** The line under a client's name: what is wrong, or what it is. */
function Subtitle({ client, status }: { client: ClientView; status: ClientStatus }) {
  const T = useTheme();
  if (client.Identifying) {
    return (
      <Text style={[Styles.Subtitle, Styles.Strong, { color: T.Accent }]} numberOfLines={1}>
        Identifying…
      </Text>
    );
  }
  const Warning = status === 'DEGRADED' ? (client.DegradedWarnings || [])[0] : undefined;
  if (Warning) {
    // The reason, not the word. "Degraded" alone sends the operator to the desk
    // to find out what is actually wrong.
    return (
      <Text
        style={[Styles.Subtitle, Styles.Strong, { color: T.Status.DEGRADED }]}
        numberOfLines={1}
      >
        {Warning}
      </Text>
    );
  }
  // Refused or refusing: why, where a healthy client says what it is.
  const Blocked = status === 'OFFLINE' ? BlockedReason(client) : null;
  if (Blocked) {
    return (
      <Text style={[Styles.Subtitle, Styles.Strong, { color: T.Status.OFFLINE }]} numberOfLines={1}>
        {Blocked}
      </Text>
    );
  }
  const IsClient = String(client.Type) === 'client';
  const Detail = IsClient
    ? [client.Hostname, client.IP].filter(Boolean).join(' · ')
    : TypeLabel[String(client.Type)] || String(client.Type);
  if (!Detail) return null;
  return (
    <Text style={[Styles.Subtitle, { color: T.TextMuted }]} numberOfLines={1}>
      {Detail}
    </Text>
  );
}

/** What sits at a row's right: the state in its colour, or the offline counter. */
function Trailing({ client, status }: { client: ClientView; status: ClientStatus }) {
  const T = useTheme();
  // There, switched on and trying: a count of how long it has been "down"
  // would say the opposite.
  const Blocked = status === 'OFFLINE' ? BlockedStatusWord(client) : null;
  if (Blocked) {
    return <Text style={[Styles.TrailingLabel, { color: T.Status.OFFLINE }]}>{Blocked}</Text>;
  }
  if (status === 'OFFLINE' && client.LastSeen) {
    return (
      <View style={Styles.Trailing}>
        <Text style={[Styles.TrailingLabel, { color: T.Status.OFFLINE }]}>Offline</Text>
        <OfflineCounter since={client.LastSeen} color={T.TextMuted} />
      </View>
    );
  }
  return (
    <Text style={[Styles.TrailingLabel, { color: T.Status[status] }]}>{StatusLabel[status]}</Text>
  );
}

/** The selection tick that takes the status dot's place while selecting. */
function Tick({ on }: { on: boolean }) {
  const T = useTheme();
  return (
    <View
      style={[
        Styles.Tick,
        { borderColor: on ? T.Accent : T.TextFaint },
        on && { backgroundColor: T.Accent },
      ]}
    >
      {on ? <MaterialCommunityIcons name="check" size={14} color={T.AccentText} /> : null}
    </View>
  );
}

interface EntityProps {
  client: ClientView;
  status: ClientStatus;
  selected?: boolean;
  /** Whether the list is in selection mode at all. */
  showSelection?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  /** The last row in its card draws no divider. */
  last?: boolean;
}

/** One client as a row in a ListCard - the phone layout. */
export function ClientRow({
  client,
  status,
  selected = false,
  showSelection = false,
  onPress,
  onLongPress,
  last = false,
}: EntityProps) {
  const T = useTheme();
  const Label = EntityLabel(client);

  return (
    <Pressable
      accessibilityRole={showSelection ? 'checkbox' : 'button'}
      accessibilityLabel={`${Label}, ${StatusWord(client, status)}`}
      accessibilityState={showSelection ? { checked: selected } : undefined}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        Styles.Row,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: T.Border },
        selected && { backgroundColor: T.AccentSoft },
        pressed && { backgroundColor: T.SurfacePressed },
      ]}
    >
      <View style={Styles.Lead}>
        {showSelection ? <Tick on={selected} /> : <StatusDot status={status} />}
      </View>
      <View style={Styles.Body}>
        <Text style={[Styles.Name, { color: T.Text }]} numberOfLines={1}>
          {Label}
        </Text>
        <Subtitle client={client} status={status} />
      </View>
      <Trailing client={client} status={status} />
      {showSelection ? null : (
        <MaterialCommunityIcons name="chevron-right" size={22} color={T.TextFaint} />
      )}
    </Pressable>
  );
}

/** A CPU or RAM bar, on the tile. */
function VitalBar({ label, percent }: { label: string; percent: number }) {
  const T = useTheme();
  const Clamped = Math.max(0, Math.min(100, percent));
  return (
    <View style={Styles.BarRow}>
      <Text style={[Styles.BarLabel, { color: T.TextMuted }]}>{label}</Text>
      <View style={[Styles.BarTrack, { backgroundColor: T.Track }]}>
        <View style={[Styles.BarFill, { width: `${Clamped}%`, backgroundColor: T.Accent }]} />
      </View>
    </View>
  );
}

/**
 * One client as a card in a grid - the tablet layout, where there is room for
 * the desk tile's vitals as well as its state.
 */
export function ClientTile({
  client,
  status,
  selected = false,
  showSelection = false,
  onPress,
  onLongPress,
}: EntityProps) {
  const T = useTheme();
  const Label = EntityLabel(client);
  // RAM arrives as a STRING (the client sends it through toFixed(2)). Reading it
  // as a number without coercing renders an empty bar rather than throwing.
  const Cpu = client.Vitals?.CPU?.UsagePercentage;
  const Ram = Number(client.Vitals?.Ram?.UsagePercentage);
  const ShowVitals = status === 'ONLINE' && (Cpu !== undefined || Number.isFinite(Ram));

  return (
    <Pressable
      accessibilityRole={showSelection ? 'checkbox' : 'button'}
      accessibilityLabel={`${Label}, ${StatusWord(client, status)}`}
      accessibilityState={showSelection ? { checked: selected } : undefined}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        Styles.Tile,
        { backgroundColor: pressed ? T.SurfacePressed : T.Surface },
        { borderColor: selected ? T.Accent : client.Identifying ? T.Accent : 'transparent' },
      ]}
    >
      <View style={[Styles.Accent, { backgroundColor: T.Status[status] }]} />
      <View style={Styles.TileHeader}>
        <Text style={[Styles.Name, Styles.TileName, { color: T.Text }]} numberOfLines={1}>
          {Label}
        </Text>
        {showSelection ? <Tick on={selected} /> : null}
      </View>
      <Subtitle client={client} status={status} />
      <View style={Styles.TileFooter}>
        {ShowVitals && !client.Identifying ? (
          <View style={Styles.Bars}>
            <VitalBar label="CPU" percent={Cpu ?? 0} />
            <VitalBar label="RAM" percent={Number.isFinite(Ram) ? Ram : 0} />
          </View>
        ) : (
          <Trailing client={client} status={status} />
        )}
      </View>
    </Pressable>
  );
}

/** The width a tile is laid out at, so a grid of them stays even. */
export const TILE_WIDTH = 236;

const Styles = StyleSheet.create({
  PillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Tight + 2,
  },
  Counter: {
    fontSize: FontSize.Caption,
    fontVariant: ['tabular-nums'],
  },
  Row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Medium,
    minHeight: MinTouchTarget + 12,
    paddingVertical: Spacing.Medium,
    paddingLeft: Spacing.Large,
    paddingRight: Spacing.Medium,
  },
  Lead: {
    width: 22,
    alignItems: 'center',
  },
  Body: {
    flex: 1,
    gap: 2,
  },
  Name: {
    fontSize: FontSize.Body,
    fontWeight: '600',
  },
  Subtitle: {
    fontSize: FontSize.Small,
  },
  Strong: {
    fontWeight: '600',
  },
  Trailing: {
    alignItems: 'flex-end',
    gap: 1,
  },
  TrailingLabel: {
    fontSize: FontSize.Small,
    fontWeight: '600',
  },
  Tick: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  Tile: {
    width: TILE_WIDTH,
    minHeight: 112,
    borderRadius: Radius.Large,
    borderWidth: 2,
    paddingVertical: Spacing.Medium,
    paddingLeft: Spacing.Large + 2,
    paddingRight: Spacing.Medium,
    gap: 2,
    overflow: 'hidden',
  },
  // The Portal's report-card accent bar, carrying the client's state.
  Accent: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 5,
  },
  TileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
  },
  TileName: {
    flex: 1,
    fontSize: FontSize.Title,
  },
  TileFooter: {
    marginTop: 'auto',
    paddingTop: Spacing.Small,
    alignItems: 'flex-start',
  },
  Bars: {
    alignSelf: 'stretch',
    gap: 4,
  },
  BarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
  },
  BarLabel: {
    width: 28,
    fontSize: 10,
    fontWeight: '700',
  },
  BarTrack: {
    flex: 1,
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
  },
  BarFill: {
    height: '100%',
    borderRadius: 3,
  },
});
