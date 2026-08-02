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
import { Button, Card, Muted, ScrollScreen, SectionTitle } from '../src/ui/components';
import { Colours, FontSize, MinTouchTarget, Radius, Spacing } from '../src/ui/theme';

const PIN_LENGTH = 4;

export default function PairScreen() {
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
    router.replace('/(connected)/workspace');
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
      <Card>
        <Text style={Styles.ServerName}>{Name}</Text>
        <Muted>
          {Host}:{Port}
        </Muted>
      </Card>

      {Message ? (
        <Card style={Styles.FailureCard}>
          <Text style={Styles.FailureText}>{Message}</Text>
        </Card>
      ) : null}

      {PinRequired ? (
        <>
          <SectionTitle>Workspace PIN</SectionTitle>
          <View style={Styles.PinRow}>
            {Array.from({ length: PIN_LENGTH }).map((_, Index) => (
              <View
                key={Index}
                style={[Styles.PinDot, Index < Pin.length && Styles.PinDotFilled]}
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

          <Muted>
            The workspace PIN is the same 4-digit code the ShowTrak Web UI asks for. It is set under
            Web UI in the server’s Settings.
          </Muted>
        </>
      ) : (
        <>
          <Muted>This workspace has no PIN, so no code is needed.</Muted>
          <Button
            label={Busy ? 'Pairing…' : 'Pair this device'}
            tone="primary"
            disabled={Busy || LockedOut}
            onPress={() => Attempt('')}
          />
        </>
      )}

      {PinRequired ? (
        <Button
          label="This workspace has no PIN"
          disabled={Busy || LockedOut}
          onPress={() => Attempt('')}
        />
      ) : null}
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
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label === '⌫' ? 'Delete' : label}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        Styles.Key,
        disabled && Styles.KeyDisabled,
        pressed && Styles.KeyPressed,
      ]}
    >
      <Text style={Styles.KeyLabel}>{label}</Text>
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

const Styles = StyleSheet.create({
  ServerName: {
    color: Colours.Text,
    fontSize: FontSize.Title,
    fontWeight: '700',
  },
  FailureCard: {
    borderColor: Colours.Danger,
  },
  FailureText: {
    color: Colours.Text,
    fontSize: FontSize.Body,
    lineHeight: 21,
  },
  PinRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: Spacing.Large,
    paddingVertical: Spacing.Medium,
  },
  PinDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: Colours.Border,
  },
  PinDotFilled: {
    backgroundColor: Colours.Accent,
    borderColor: Colours.Accent,
  },
  Keypad: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.Medium,
    justifyContent: 'center',
  },
  Key: {
    width: '30%',
    minHeight: MinTouchTarget + 20,
    borderRadius: Radius.Medium,
    backgroundColor: Colours.SurfaceRaised,
    borderWidth: 1,
    borderColor: Colours.Border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  KeySpacer: {
    width: '30%',
  },
  KeyDisabled: {
    opacity: 0.35,
  },
  KeyPressed: {
    opacity: 0.6,
  },
  KeyLabel: {
    color: Colours.Text,
    fontSize: FontSize.Heading,
    fontWeight: '600',
  },
});
