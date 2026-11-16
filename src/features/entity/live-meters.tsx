// Live audio meters for a monitor's checks — the desk's live-levels card.
//
// The server streams every streaming check's meters to the device that asked,
// several times a second, while the monitor's Status tab is open. The stream is
// opened here, reopened after a reconnect (a reconnect ends it), and closed the
// moment the tab is left: a held stream can keep a device's only control
// connection busy, so it must not outlive the screen that wanted it.
//
// Frames land in a small store rather than in screen state, so a frame
// re-draws only the meters, not the timelines and cards around them.

import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { MonitorLiveLevelsChannel, MonitorLiveLevelsSnapshot } from '@showtrak/server-sdk';

import {
  FormatFader,
  FormatLevel,
  GroupChannels,
  LevelPercent,
  LevelZoneOf,
  LiveLevelsStatus,
  NextPeak,
  type LevelZone,
  type PeakState,
} from '../../lib/live-levels';
import { useCapabilities, useSession } from '../../state/hooks';
import { Session } from '../../state/session';
import { FontSize, Spacing, useTheme, type Palette } from '../../ui/theme';
import { ChannelControl } from './live-control';

// --- The store -------------------------------------------------------------------

let Current: MonitorLiveLevelsSnapshot | null = null;
const Listeners = new Set<() => void>();

function SetSnapshot(next: MonitorLiveLevelsSnapshot | null) {
  Current = next;
  for (const Listener of Listeners) Listener();
}

function Subscribe(listener: () => void) {
  Listeners.add(listener);
  return () => Listeners.delete(listener);
}

/**
 * Stream a monitor's meters while `enabled`. Opened on the way in and after
 * every reconnect; closed on the way out.
 */
export function useLiveLevelsStream(targetId: number, enabled: boolean) {
  const { status } = useSession();
  const Connected = status === 'connected';

  useEffect(() => {
    const Controller = Session.getController();
    if (!enabled || !Connected || !Controller?.openLiveLevels || !Controller.on) return;
    let Active = true;
    const Off = Controller.on('liveLevels', (Snapshot) => {
      if (Active && Snapshot.TargetID === targetId) SetSnapshot(Snapshot);
    });
    void Controller.openLiveLevels(targetId).then((Result) => {
      if (Active && Result.ok) SetSnapshot(Result.result);
    });
    return () => {
      Active = false;
      Off();
      Controller.closeLiveLevels?.();
      SetSnapshot(null);
    };
  }, [targetId, enabled, Connected]);
}

function ReadTargetId(): number | null {
  return Current?.TargetID ?? null;
}

/** One check's meters from the stream, or null when it is not streaming. */
function useLiveCheck(checkId: number) {
  const Get = useCallback(
    () => Current?.Checks.find((Check) => Check.CheckID === checkId) ?? null,
    [checkId]
  );
  return useSyncExternalStore(Subscribe, Get, Get);
}

// --- The meters ------------------------------------------------------------------

function ZoneColour(zone: LevelZone, t: Palette): string {
  return zone === 'clip' ? t.Status.OFFLINE : zone === 'hot' ? t.Warning : t.Status.ONLINE;
}

/** One channel: name and level, the bar with its peak marker, then fader and mute. */
function Strip({
  channel,
  control,
}: {
  channel: MonitorLiveLevelsChannel;
  /** Where to send fader and mute changes, when this phone may make them. */
  control: { targetId: number; checkId: number; live: boolean } | null;
}) {
  const T = useTheme();
  // Peak hold is per channel and survives frames, so it lives in a ref.
  const Peak = useRef<PeakState | undefined>(undefined);
  Peak.current = NextPeak(Peak.current, channel.Db, Date.now());
  const Percent = LevelPercent(channel.Db);
  const PeakPercent = LevelPercent(Peak.current.db);
  const Zone = LevelZoneOf(channel.Db);
  return (
    <View style={Styles.Strip}>
      <View style={Styles.StripHead}>
        <Text style={[Styles.Label, { color: T.Text }]} numberOfLines={1}>
          {channel.Label}
        </Text>
        <Text style={[Styles.Level, { color: T.TextMuted }]}>{FormatLevel(channel.Db)}</Text>
      </View>
      <View
        style={[Styles.Track, { backgroundColor: T.Track }]}
        accessibilityRole="progressbar"
        accessibilityLabel={`${channel.Label}, ${FormatLevel(channel.Db)}`}
      >
        <View
          style={[Styles.Fill, { width: `${Percent}%`, backgroundColor: ZoneColour(Zone, T) }]}
        />
        {PeakPercent > 0 ? (
          <View
            style={[
              Styles.Peak,
              {
                left: `${PeakPercent}%`,
                backgroundColor: ZoneColour(LevelZoneOf(Peak.current.db), T),
              },
            ]}
          />
        ) : null}
      </View>
      {control && channel.Control ? (
        <ChannelControl
          targetId={control.targetId}
          checkId={control.checkId}
          channel={channel}
          live={control.live}
        />
      ) : channel.Fader !== undefined || channel.Muted !== undefined ? (
        <View style={Styles.Controls}>
          {channel.Fader !== undefined ? (
            <Text style={[Styles.Small, { color: T.TextMuted }]}>
              Fader {FormatFader(channel.Fader)}
            </Text>
          ) : null}
          {channel.Muted ? (
            <View style={Styles.Muted}>
              <MaterialCommunityIcons name="volume-mute" size={13} color={T.Status.OFFLINE} />
              <Text style={[Styles.Small, { color: T.Status.OFFLINE }]}>Muted</Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/**
 * A check's live meters, if it is streaming. Renders nothing for a check that
 * does not stream, so it can sit under every check's timeline.
 */
export function LiveMeters({ checkId }: { checkId: number }) {
  const T = useTheme();
  const Check = useLiveCheck(checkId);
  const TargetId = useSyncExternalStore(Subscribe, ReadTargetId, ReadTargetId);
  // Moving a fader is a monitoring action: allowed in Show mode, unless the
  // server has switched monitoring actions off for remotes.
  const { monitoringActions } = useCapabilities();
  if (!Check) return null;
  const Status = LiveLevelsStatus(Check);
  const Control =
    monitoringActions && TargetId != null
      ? { targetId: TargetId, checkId, live: Check.State === 'live' }
      : null;
  const StatusColour =
    Status.kind === 'live'
      ? T.Status.ONLINE
      : Status.kind === 'connecting'
        ? T.TextMuted
        : T.Status.DEGRADED;
  return (
    <View style={[Styles.Card, { borderTopColor: T.Border }]}>
      <View style={Styles.Head}>
        <MaterialCommunityIcons name="equalizer" size={16} color={T.Accent} />
        <Text style={[Styles.Title, { color: T.Text }]}>Live levels</Text>
        <View style={[Styles.Dot, { backgroundColor: StatusColour }]} />
        <Text style={[Styles.Small, { color: StatusColour }]} numberOfLines={2}>
          {Status.text}
        </Text>
      </View>
      {GroupChannels(Check.Channels).map((Group) => (
        <View key={Group.name || 'channels'} style={Styles.Group}>
          {Group.name ? (
            <Text style={[Styles.GroupName, { color: T.TextMuted }]}>{Group.name}</Text>
          ) : null}
          {Group.channels.map((Channel) => (
            <Strip key={Channel.ID} channel={Channel} control={Control} />
          ))}
        </View>
      ))}
    </View>
  );
}

const Styles = StyleSheet.create({
  Card: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.Medium,
    gap: Spacing.Medium,
  },
  Head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.Small },
  Title: { fontSize: FontSize.Body, fontWeight: '700', flexShrink: 0 },
  Dot: { width: 8, height: 8, borderRadius: 4, marginLeft: Spacing.Tight },
  Group: { gap: Spacing.Small },
  GroupName: {
    fontSize: FontSize.Caption,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  Strip: { gap: 4 },
  StripHead: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.Small },
  Label: { flex: 1, fontSize: FontSize.Small, fontWeight: '600' },
  Level: { fontSize: FontSize.Caption, fontVariant: ['tabular-nums'] },
  Track: { height: 10, borderRadius: 5, overflow: 'hidden' },
  Fill: { height: '100%', borderRadius: 5 },
  Peak: { position: 'absolute', top: 0, bottom: 0, width: 2, marginLeft: -1 },
  Controls: { flexDirection: 'row', alignItems: 'center', gap: Spacing.Medium },
  Muted: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  Small: { fontSize: FontSize.Caption, flexShrink: 1 },
});
