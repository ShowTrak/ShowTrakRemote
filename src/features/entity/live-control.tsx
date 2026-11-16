// A channel's fader and mute, for checks whose live levels have control on
// (the TASCAM MX-8A's "Live input control" and "Live output control").
//
// Changes go to the device straight away, with no confirmation, exactly as
// they do from the desk — this is a mixer fader, and a fader that asks first
// is not one. While a fader is dragged at most one change goes out every
// 100 ms, then the final position is sent once more, marked final, on release.
// For a moment after a move the pushed readings leave the control alone, so it
// does not jump back to where the device was a frame ago.
//
// React Native has no slider, and a native one would be a new dependency, so
// this is a plain track and thumb driven by a PanResponder: drag anywhere on
// the track, or use − and + for half-dB steps. Screen readers get an
// adjustable control that steps the same way.

import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { MonitorLiveLevelsChannel } from '@showtrak/server-sdk';

import {
  CreateThrottledSender,
  FADER_HOLD_AFTER_MOVE_MS,
  FaderToSlider,
  FormatFader,
  FractionToSlider,
  SliderFraction,
  SliderToFader,
  StepFader,
} from '../../lib/live-levels';
import { Change } from '../../state/session';
import { RunReported } from '../../ui/components';
import { FontSize, MinTouchTarget, Radius, Spacing, useTheme } from '../../ui/theme';

type LevelChange = { Fader: number | null } | { Muted: boolean };

/** Send one change to a channel. Mid-drag failures stay quiet; the release reports. */
function SendLevel(
  targetId: number,
  checkId: number,
  channelId: string,
  change: LevelChange,
  final: boolean
): Promise<{ ok: boolean; detail: string }> {
  return Change((C) =>
    C.rpc?.('MonitorLiveLevels:Set', [targetId, checkId, channelId, change, final])
  );
}

export function ChannelControl({
  targetId,
  checkId,
  channel,
  live,
}: {
  targetId: number;
  checkId: number;
  channel: MonitorLiveLevelsChannel;
  /** The stream is live; before that the device's positions are not known. */
  live: boolean;
}) {
  const T = useTheme();
  // What the control shows while it is being moved, and for a moment after.
  const [Local, SetLocal] = useState<{ fader?: number | null; muted?: boolean } | null>(null);
  const HeldUntil = useRef(0);
  const Dragging = useRef(false);
  const Width = useRef(1);
  const StartFraction = useRef(0);

  const Sender = useMemo(
    () =>
      CreateThrottledSender<number | null>((Fader, Final) => {
        HeldUntil.current = Date.now() + FADER_HOLD_AFTER_MOVE_MS;
        const Pending = SendLevel(targetId, checkId, channel.ID, { Fader }, Final);
        if (Final)
          void RunReported(() => Pending.then((Result) => (Result.ok ? undefined : Result)));
      }),
    [targetId, checkId, channel.ID]
  );
  useEffect(() => () => Sender.cancel(), [Sender]);

  // Let pushed readings take over again once the hold has lapsed.
  useEffect(() => {
    if (!Local || Dragging.current) return;
    const Wait = HeldUntil.current - Date.now();
    const Timer = setTimeout(() => SetLocal(null), Math.max(0, Wait));
    return () => clearTimeout(Timer);
  }, [Local, channel.Fader, channel.Muted]);

  const Fader = Local && 'fader' in Local ? (Local.fader ?? null) : channel.Fader;
  const Muted = Local && Local.muted !== undefined ? Local.muted : channel.Muted;
  const CanFade = live && channel.Fader !== undefined;
  const CanMute = live && channel.Muted !== undefined;
  const Fraction = SliderFraction(FaderToSlider(Fader));

  const Move = (Next: number | null, Final: boolean) => {
    SetLocal((Current) => ({ ...Current, fader: Next }));
    if (Final) Sender.finish(Next);
    else Sender.update(Next);
  };

  const FromFraction = (F: number) => SliderToFader(FractionToSlider(F));

  const Pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => CanFade,
        onMoveShouldSetPanResponder: () => CanFade,
        // A fader inside a scrolling screen must keep the gesture once it has it.
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (Event) => {
          Dragging.current = true;
          StartFraction.current = Event.nativeEvent.locationX / Width.current;
          Move(FromFraction(StartFraction.current), false);
        },
        onPanResponderMove: (_Event, Gesture) => {
          Move(FromFraction(StartFraction.current + Gesture.dx / Width.current), false);
        },
        onPanResponderRelease: (_Event, Gesture) => {
          Dragging.current = false;
          Move(FromFraction(StartFraction.current + Gesture.dx / Width.current), true);
        },
        onPanResponderTerminate: (_Event, Gesture) => {
          Dragging.current = false;
          Move(FromFraction(StartFraction.current + Gesture.dx / Width.current), true);
        },
      }),
    // Move and FromFraction only close over refs, state setters and the sender.
    [CanFade, Sender]
  );

  const Step = (Direction: 1 | -1) => {
    if (!CanFade) return;
    HeldUntil.current = Date.now() + FADER_HOLD_AFTER_MOVE_MS;
    Move(StepFader(Fader, Direction), true);
  };

  const ToggleMute = () => {
    if (!CanMute) return;
    const Next = !Muted;
    HeldUntil.current = Date.now() + FADER_HOLD_AFTER_MOVE_MS;
    SetLocal((Current) => ({ ...Current, muted: Next }));
    void RunReported(() => SendLevel(targetId, checkId, channel.ID, { Muted: Next }, true));
  };

  return (
    <View style={Styles.Row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${channel.Label} down half a dB`}
        disabled={!CanFade}
        onPress={() => Step(-1)}
        hitSlop={6}
        style={({ pressed }) => [
          Styles.StepButton,
          { borderColor: T.Border, backgroundColor: pressed ? T.SurfacePressed : T.Input },
          !CanFade && Styles.Disabled,
        ]}
      >
        <MaterialCommunityIcons name="minus" size={18} color={T.Text} />
      </Pressable>

      <View
        style={[Styles.Track, !CanFade && Styles.Disabled]}
        onLayout={(Event) => {
          Width.current = Math.max(1, Event.nativeEvent.layout.width);
        }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={`${channel.Label} fader`}
        accessibilityValue={{ text: `${FormatFader(Fader)} dB` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(Event) =>
          Step(Event.nativeEvent.actionName === 'increment' ? 1 : -1)
        }
        {...Pan.panHandlers}
      >
        {/* The visible groove and thumb ignore touches, so a touch's position is
            always measured against the track itself. */}
        <View pointerEvents="none" style={[Styles.Groove, { backgroundColor: T.Track }]}>
          <View
            style={[
              Styles.GrooveFill,
              { width: `${Fraction * 100}%`, backgroundColor: Muted ? T.TextFaint : T.Accent },
            ]}
          />
        </View>
        <View
          pointerEvents="none"
          style={[
            Styles.Thumb,
            {
              left: `${Fraction * 100}%`,
              backgroundColor: T.Surface,
              borderColor: Muted ? T.TextFaint : T.Accent,
            },
          ]}
        />
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${channel.Label} up half a dB`}
        disabled={!CanFade}
        onPress={() => Step(1)}
        hitSlop={6}
        style={({ pressed }) => [
          Styles.StepButton,
          { borderColor: T.Border, backgroundColor: pressed ? T.SurfacePressed : T.Input },
          !CanFade && Styles.Disabled,
        ]}
      >
        <MaterialCommunityIcons name="plus" size={18} color={T.Text} />
      </Pressable>

      <Text style={[Styles.Readout, { color: T.TextMuted }]}>{FormatFader(Fader)}</Text>

      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: !!Muted, disabled: !CanMute }}
        accessibilityLabel={`Mute ${channel.Label}`}
        disabled={!CanMute}
        onPress={ToggleMute}
        hitSlop={6}
        style={({ pressed }) => [
          Styles.Mute,
          {
            backgroundColor: Muted ? T.Status.OFFLINE : pressed ? T.SurfacePressed : T.Input,
            borderColor: Muted ? T.Status.OFFLINE : T.Border,
          },
          !CanMute && Styles.Disabled,
        ]}
      >
        <MaterialCommunityIcons
          name={Muted ? 'volume-off' : 'volume-high'}
          size={16}
          color={Muted ? '#ffffff' : T.Text}
        />
        <Text style={[Styles.MuteText, { color: Muted ? '#ffffff' : T.Text }]}>M</Text>
      </Pressable>
    </View>
  );
}

const THUMB = 26;

const Styles = StyleSheet.create({
  Row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.Small },
  StepButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  Track: { flex: 1, height: MinTouchTarget, justifyContent: 'center' },
  Groove: { height: 6, borderRadius: 3, overflow: 'hidden' },
  GrooveFill: { height: '100%' },
  Thumb: {
    position: 'absolute',
    width: THUMB,
    height: THUMB,
    marginLeft: -THUMB / 2,
    borderRadius: THUMB / 2,
    borderWidth: 3,
  },
  Readout: {
    width: 44,
    textAlign: 'right',
    fontSize: FontSize.Caption,
    fontVariant: ['tabular-nums'],
  },
  Mute: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    height: 36,
    paddingHorizontal: Spacing.Small,
    borderRadius: Radius.Medium,
    borderWidth: 1,
  },
  MuteText: { fontSize: FontSize.Caption, fontWeight: '800' },
  Disabled: { opacity: 0.4 },
});
