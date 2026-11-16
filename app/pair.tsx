// Pairing.
//
// Every failure the server can return has its own screen state, because they
// have genuinely different remedies and "something went wrong" would send the
// operator to the wrong one. A wrong PIN is retried here; a disabled feature
// needs someone at the desk; a rate limit needs waiting out with a visible
// countdown, because an unexplained refusal reads as the app being broken.
//
// The PIN is a 4-digit workspace code, so the keypad is custom rather than a
// text field: it is faster one-handed, it cannot produce an invalid value, and
// it submits itself on the fourth digit.

import { useEffect, useMemo, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { ShowTrakControlClient, type PairErrorCode } from '@showtrak/server-sdk';

import { SaveDeviceToken } from '../src/lib/history';
import { PairFailureMessage } from '../src/lib/wording';
import { Session } from '../src/state/session';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import { Button, Card, IconDisc, Muted, ScrollScreen, SectionTitle } from '../src/ui/components';
import { FontSize, Spacing, Tint, useTheme } from '../src/ui/theme';

const PIN_LENGTH = 4;

export default function PairScreen() {
  const T = useTheme();
  const Params = useLocalSearchParams<{
    identity: string;
    name: string;
    host: string;
    port: string;
    pinRequired: string;
  }>();

  const Host = String(Params.host || '');
  const Port = Number(Params.port || 3000);
  const Name = String(Params.name || Host);
  const Identity = String(Params.identity || '');
  // 'unknown' comes from manual entry, where no TXT record was ever seen. Offer
  // the keypad in that case: an empty PIN is accepted by a workspace that has
  // none, and one that has a PIN will say so.
  const PinRequired = Params.pinRequired !== '0';

  const [Pin, SetPin] = useState('');
  const [Busy, SetBusy] = useState(false);
  const [Failure, SetFailure] = useState<PairErrorCode | null>(null);
  const [RetryAfterMs, SetRetryAfterMs] = useState(0);

  // A visible countdown, because a lockout with no explanation is
  // indistinguishable from a broken app.
  useEffect(() => {
    if (RetryAfterMs <= 0) return;
    const Timer = setInterval(() => {
      SetRetryAfterMs((Current) => Math.max(0, Current - 1000));
    }, 1000);
    return () => clearInterval(Timer);
  }, [RetryAfterMs]);

  const LockedOut = RetryAfterMs > 0;

  const Attempt = async (WithPin: string) => {
    if (Busy || LockedOut) return;
    SetBusy(true);
    SetFailure(null);

    const Result = await ShowTrakControlClient.pair({
      host: Host,
      port: Port,
      pin: WithPin || undefined,
      deviceName: DeviceName(),
      platform: DevicePlatform(),
    });

    SetBusy(false);

    if (!Result.ok) {
      SetPin('');
      SetFailure(Result.code);
      if (Result.retryAfterMs) SetRetryAfterMs(Result.retryAfterMs);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }

    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await SaveDeviceToken(Identity, Result.deviceToken);
    Session.connect({ identity: Identity, name: Name, host: Host, port: Port }, Result.deviceToken);
    router.replace('/home');
  };

  const Press = (Digit: string) => {
    if (Busy || LockedOut) return;
    void Haptics.selectionAsync();
    const Next = (Pin + Digit).slice(0, PIN_LENGTH);
    SetPin(Next);
    // Submit on the last digit rather than making them reach for a button: the
    // PIN is fixed-length, so there is nothing to confirm.
    if (Next.length === PIN_LENGTH) void Attempt(Next);
  };

  const Backspace = () => {
    void Haptics.selectionAsync();
    SetPin((Current) => Current.slice(0, -1));
  };

  const Message = useMemo(() => PairFailureMessage(Failure, RetryAfterMs), [Failure, RetryAfterMs]);

  return (
    <ScrollScreen>
      <SectionTitle>Pairing with</SectionTitle>
      <Card style={Styles.ServerCard}>
        <IconDisc name="server-network" colour={T.Accent} size={42} />
        <View style={Styles.ServerText}>
          <Text style={[Styles.ServerName, { color: T.Text }]} numberOfLines={1}>
            {Name}
          </Text>
          <Muted>
            {Host}:{Port}
          </Muted>
        </View>
      </Card>

      {Message ? (
        <Card
          style={[
            Styles.FailureCard,
            { backgroundColor: Tint(T.Danger, 0.12), borderColor: Tint(T.Danger, 0.5) },
          ]}
        >
          <MaterialCommunityIcons name="alert-circle-outline" size={20} color={T.Danger} />
          <Text style={[Styles.FailureText, { color: T.Text }]}>{Message}</Text>
        </Card>
      ) : null}

      {PinRequired ? (
        <>
          <Text style={[Styles.PinTitle, { color: T.Text }]}>Enter the workspace PIN</Text>
          <View style={Styles.PinRow}>
            {Array.from({ length: PIN_LENGTH }).map((_, Index) => (
              <View
                key={Index}
                style={[
                  Styles.PinDot,
                  { borderColor: T.TextFaint },
                  Index < Pin.length && { backgroundColor: T.Accent, borderColor: T.Accent },
                ]}
              />
            ))}
          </View>

          <View style={Styles.Keypad}>
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((Digit) => (
              <Key
                key={Digit}
                label={Digit}
                onPress={() => Press(Digit)}
                disabled={Busy || LockedOut}
              />
            ))}
            <View style={Styles.KeySpacer} />
            <Key label="0" onPress={() => Press('0')} disabled={Busy || LockedOut} />
            <Key label="⌫" onPress={Backspace} disabled={Busy || LockedOut || Pin.length === 0} />
          </View>

          <Muted style={Styles.Centred}>
            The workspace PIN is the same 4-digit code the ShowTrak Web UI asks for. It is set under
            Web UI in the server’s Settings.
          </Muted>
          <Button
            label="This workspace has no PIN"
            tone="ghost"
            disabled={Busy || LockedOut}
            onPress={() => Attempt('')}
          />
        </>
      ) : (
        <>
          <Muted>This workspace has no PIN, so no code is needed.</Muted>
          <Button
            label={Busy ? 'Pairing…' : 'Pair this device'}
            tone="primary"
            icon="link-variant"
            disabled={Busy || LockedOut}
            onPress={() => Attempt('')}
          />
        </>
      )}
    </ScrollScreen>
  );
}

function Key({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled: boolean;
}) {
  const T = useTheme();
  const Delete = label === '⌫';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={Delete ? 'Delete' : label}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        Styles.Key,
        { backgroundColor: Delete ? 'transparent' : pressed ? T.SurfacePressed : T.Surface },
        disabled && { opacity: 0.35 },
      ]}
    >
      {Delete ? (
        <MaterialCommunityIcons name="backspace-outline" size={26} color={T.Text} />
      ) : (
        <Text style={[Styles.KeyLabel, { color: T.Text }]}>{label}</Text>
      )}
    </Pressable>
  );
}

// Shown in the server's paired-devices list, so it has to be something the
// operator can recognise weeks later when deciding what to revoke.
function DeviceName(): string {
  const { Platform } = require('react-native') as typeof import('react-native');
  return Platform.OS === 'ios' ? 'iPhone (ShowTrak Remote)' : 'Android (ShowTrak Remote)';
}

function DevicePlatform(): 'ios' | 'android' {
  const { Platform } = require('react-native') as typeof import('react-native');
  return Platform.OS === 'ios' ? 'ios' : 'android';
}

const KEY_SIZE = 76;

const Styles = StyleSheet.create({
  ServerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Medium,
  },
  ServerText: {
    flex: 1,
    gap: 2,
  },
  ServerName: {
    fontSize: FontSize.Title,
    fontWeight: '700',
  },
  FailureCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.Medium,
    borderWidth: 1,
  },
  FailureText: {
    flex: 1,
    fontSize: FontSize.Body,
    lineHeight: 21,
  },
  PinTitle: {
    fontSize: FontSize.Title,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: Spacing.Medium,
  },
  PinRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: Spacing.Large + 4,
    paddingVertical: Spacing.Medium,
  },
  PinDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
  },
  // Three round keys a row, centred, as the system passcode pad lays them out.
  Keypad: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    columnGap: Spacing.XLarge,
    rowGap: Spacing.Large,
    alignSelf: 'center',
    width: KEY_SIZE * 3 + Spacing.XLarge * 2,
  },
  Key: {
    width: KEY_SIZE,
    height: KEY_SIZE,
    borderRadius: KEY_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  KeySpacer: {
    width: KEY_SIZE,
  },
  KeyLabel: {
    fontSize: 30,
    fontWeight: '500',
  },
  Centred: {
    textAlign: 'center',
  },
});
