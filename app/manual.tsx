// Manual address entry.
//
// Not a fallback. Venue networks block multicast, split VLANs and isolate
// clients; iOS returns nothing at all when Local Network access was denied, with
// no error to catch; the Android emulator cannot see the host's network. On any
// of those, discovery will never work and this is the only door.
//
// There is no identity to key on before connecting - that arrives in the TXT
// record, which we never saw. So a manually-entered server is keyed on its
// address until the first successful pairing, at which point the real identity
// takes over. That is why the pair screen carries the identity forward rather
// than this one deciding it.

import { useState } from 'react';
import { router } from 'expo-router';
import { StyleSheet } from 'react-native';

import { Button, Card, Muted, ScrollScreen, SectionTitle, TextField } from '../src/ui/components';
import { Spacing } from '../src/ui/theme';

const DEFAULT_PORT = '3000';

export default function ManualScreen() {
  const [Host, SetHost] = useState('');
  const [Port, SetPort] = useState(DEFAULT_PORT);

  const Trimmed = Host.trim();
  const PortNumber = Number(Port);
  const PortValid = Number.isInteger(PortNumber) && PortNumber > 0 && PortNumber <= 65535;
  const Valid = Trimmed.length > 0 && PortValid;

  const Continue = () => {
    router.replace({
      pathname: '/pair',
      params: {
        // Provisional: replaced by the server's real identity once it answers.
        identity: `manual:${Trimmed}:${PortNumber}`,
        name: Trimmed,
        host: Trimmed,
        port: String(PortNumber),
        // Unknown until the handshake. The pair screen offers the PIN field
        // regardless and lets an empty PIN through - a workspace without one
        // accepts that, and a workspace with one says so clearly.
        pinRequired: 'unknown',
      },
    });
  };

  return (
    <ScrollScreen>
      <SectionTitle>Server address</SectionTitle>
      <Card style={Styles.Fields}>
        <TextField
          label="Host or IP address"
          value={Host}
          onChangeText={SetHost}
          placeholder="192.168.1.50"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          inputMode="url"
          returnKeyType="next"
          accessibilityLabel="Server host or IP address"
        />
        <TextField
          label="Port"
          value={Port}
          onChangeText={SetPort}
          placeholder={DEFAULT_PORT}
          keyboardType="number-pad"
          inputMode="numeric"
          maxLength={5}
          accessibilityLabel="Server port"
          error={PortValid ? null : 'Port must be between 1 and 65535.'}
        />
      </Card>

      <Button
        label="Continue"
        tone="primary"
        icon="arrow-right"
        disabled={!Valid}
        onPress={Continue}
      />

      <Muted>
        ShowTrak Server listens on port {DEFAULT_PORT} unless it was changed. The server’s address
        is shown under Remote Access in its Settings.
      </Muted>
    </ScrollScreen>
  );
}

const Styles = StyleSheet.create({
  Fields: {
    gap: Spacing.Medium,
  },
});
