// Status tiles.
//
// The colours come from the SDK, which mirrors the exact values the ShowTrak
// desktop paints its tiles with. That is the whole point: an operator glancing
// between the desk and their phone must not have to translate. A second palette
// defined here would drift the first time either side changed a shade.
//
// STATUS_COLOURS are rgba() strings that assume a dark surface behind them —
// they are alpha-blended over the desktop's near-black tile, which is why the
// tile below sits on Colours.Surface rather than on the screen background.

import { StyleSheet, Text, View, Pressable } from 'react-native';
import { STATUS_COLOURS, type ClientStatus, type ClientView } from '@showtrak/server-sdk';

import { Colours, FontSize, Radius, Spacing } from './theme';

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

export function StatusDot({ status }: { status: ClientStatus }) {
  return <View style={[Styles.Dot, { backgroundColor: SolidFor(status) }]} />;
}

// The rgba() tile fills are too transparent to read as a small dot, so the dot
// uses a solid equivalent. Same hue, no second source of truth for WHICH hue.
function SolidFor(status: ClientStatus): string {
  switch (status) {
    case 'ONLINE':
      return '#2ecc71';
    case 'DEGRADED':
      return '#e67e22';
    case 'OFFLINE':
      return '#e74c3c';
    default:
      return '#6a6a7a';
  }
}

export function StatusTile({
  client,
  status,
  label,
  onPress,
}: {
  client: ClientView;
  status: ClientStatus;
  label: string;
  onPress?: () => void;
}) {
  const Kind = TypeLabel[String(client.Type)] || String(client.Type);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${StatusLabel[status]}`}
      onPress={onPress}
      style={({ pressed }) => [
        Styles.Tile,
        { backgroundColor: STATUS_COLOURS[status] },
        client.Identifying && Styles.TileIdentifying,
        pressed && Styles.TilePressed,
      ]}
    >
      <View style={Styles.TileHeader}>
        <StatusDot status={status} />
        <Text style={Styles.TileKind}>{Kind}</Text>
      </View>
      <Text style={Styles.TileLabel} numberOfLines={2}>
        {label}
      </Text>
      <Text style={Styles.TileStatus}>
        {client.Identifying ? 'Identifying…' : StatusLabel[status]}
      </Text>
    </Pressable>
  );
}

const Styles = StyleSheet.create({
  Dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  Tile: {
    flex: 1,
    minWidth: 150,
    // Caps how wide a tile grows on a tablet, where a row would otherwise give
    // each one several hundred points for two short lines of text.
    maxWidth: 260,
    minHeight: 104,
    borderRadius: Radius.Medium,
    borderWidth: 1,
    borderColor: Colours.Border,
    padding: Spacing.Medium,
    gap: Spacing.Tight,
    justifyContent: 'space-between',
  },
  // A client being identified is flashing an overlay on its own screen right
  // now. The tile has to make it obvious which one you started, or the operator
  // walks the rack looking for the wrong machine.
  TileIdentifying: {
    borderColor: Colours.Accent,
    borderWidth: 2,
  },
  TilePressed: {
    opacity: 0.7,
  },
  TileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
  },
  TileKind: {
    color: Colours.TextMuted,
    fontSize: FontSize.Caption,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  TileLabel: {
    color: Colours.Text,
    fontSize: FontSize.Body,
    fontWeight: '700',
  },
  TileStatus: {
    color: Colours.Text,
    fontSize: FontSize.Caption,
    opacity: 0.9,
  },
});
