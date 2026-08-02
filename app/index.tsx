// Discovery — the first screen, and the one that decides whether the app feels
// like it works.
//
// Three ways in, in the order they are actually useful:
//
//   Remembered servers first. The server you used last is almost always the one
//   you want next, and reconnecting to it needs no typing at all — the device
//   token is already in the Keychain.
//
//   Discovered servers second, when mDNS finds anything.
//
//   Manual entry always, never hidden behind an empty state. Venue networks
//   block multicast, split VLANs and isolate clients; iOS silently returns
//   nothing when Local Network access was denied; the Android emulator is NAT'd
//   away from the host entirely. On any of those, discovery is not coming back
//   and the operator needs the other door to be visible, not discovered.

import { useCallback, useEffect, useState } from 'react';
import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';

import {
  DISCOVERY_HINT_DELAY_MS,
  EmptyDiscoveryHint,
  StartDiscovery,
  type DiscoveredServer,
} from '../src/lib/discovery';
import {
  ForgetServer,
  ReadDeviceToken,
  ReadHistory,
  type RememberedServer,
} from '../src/lib/history';
import { DescribeServer, RelativeTime } from '../src/lib/wording';
import { Session } from '../src/state/session';
import { Button, Card, Muted, Row, ScrollScreen, SectionTitle } from '../src/ui/components';
import { StatusDot } from '../src/ui/status';
import { Colours, FontSize, Spacing } from '../src/ui/theme';

export default function DiscoverScreen() {
  const [Discovered, SetDiscovered] = useState<DiscoveredServer[]>([]);
  const [History, SetHistory] = useState<RememberedServer[]>([]);
  const [Searched, SetSearched] = useState(false);

  // Re-read history on focus rather than once on mount: coming back from a
  // successful pairing should show the server that was just added.
  useFocusEffect(
    useCallback(() => {
      void ReadHistory().then(SetHistory);
    }, [])
  );

  useEffect(() => {
    const Stop = StartDiscovery(SetDiscovered);
    // Only claim "nothing found" after a fair go. mDNS answers arrive over a few
    // seconds, and a hint that appears instantly reads as a failure rather than
    // as advice.
    const Timer = setTimeout(() => SetSearched(true), DISCOVERY_HINT_DELAY_MS);
    return () => {
      Stop();
      clearTimeout(Timer);
    };
  }, []);

  const Open = async (server: {
    identity: string;
    name: string;
    host: string;
    port: number;
    pinRequired?: boolean;
  }) => {
    const Token = await ReadDeviceToken(server.identity);
    if (Token) {
      // Already paired: straight in, no PIN, no typing.
      Session.connect(
        { identity: server.identity, name: server.name, host: server.host, port: server.port },
        Token
      );
      router.push('/(connected)/workspace');
      return;
    }
    router.push({
      pathname: '/pair',
      params: {
        identity: server.identity,
        name: server.name,
        host: server.host,
        port: String(server.port),
        pinRequired: server.pinRequired ? '1' : '0',
      },
    });
  };

  const Forget = async (identity: string) => {
    await ForgetServer(identity);
    SetHistory(await ReadHistory());
  };

  // A remembered server that discovery has also just found is one row, not two —
  // and the discovered copy wins, because its address is current.
  const DiscoveredIdentities = new Set(Discovered.map((Server) => Server.identity));
  const HistoryOnly = History.filter((Entry) => !DiscoveredIdentities.has(Entry.identity));

  return (
    <ScrollScreen>
      {Discovered.length > 0 ? (
        <>
          <SectionTitle>On this network</SectionTitle>
          {Discovered.map((Server) => (
            <Card key={Server.identity}>
              <Row
                title={Server.name}
                subtitle={DescribeServer(Server)}
                leading={<StatusDot status={Server.sdkEnabled ? 'ONLINE' : 'OFFLINE'} />}
                onPress={() => void Open(Server)}
              />
              {!Server.sdkEnabled ? (
                <Muted>
                  The control API is switched off on this server, so it will refuse a connection.
                  Enable it in Settings on the server.
                </Muted>
              ) : null}
              {Server.sdkEnabled &&
              !Server.pairingEnabled &&
              !History.some((E) => E.identity === Server.identity) ? (
                <Muted>
                  This server is not accepting new devices. Turn on “Allow ShowTrak Remote Pairing”
                  in its Settings.
                </Muted>
              ) : null}
            </Card>
          ))}
        </>
      ) : (
        <Card>
          <View style={Styles.Searching}>
            {!Searched ? <ActivityIndicator color={Colours.Accent} /> : null}
            <Text style={Styles.SearchingText}>
              {Searched ? 'No servers found' : 'Looking for servers…'}
            </Text>
          </View>
          {Searched ? <Muted>{EmptyDiscoveryHint()}</Muted> : null}
        </Card>
      )}

      {HistoryOnly.length > 0 ? (
        <>
          <SectionTitle>Recent</SectionTitle>
          {HistoryOnly.map((Entry) => (
            <Card key={Entry.identity}>
              <Row
                title={Entry.name}
                subtitle={`${Entry.lastHost}:${Entry.lastPort} · last used ${RelativeTime(Entry.lastConnectedAt)}`}
                onPress={() =>
                  void Open({
                    identity: Entry.identity,
                    name: Entry.name,
                    host: Entry.lastHost,
                    port: Entry.lastPort,
                  })
                }
              />
              <Button
                label="Forget this server"
                tone="danger"
                confirm={{
                  title: `Forget ${Entry.name}?`,
                  message:
                    'This device will be unpaired locally and will need the workspace PIN to connect again.',
                  confirmLabel: 'Forget',
                }}
                onPress={() => Forget(Entry.identity)}
              />
            </Card>
          ))}
        </>
      ) : null}

      <SectionTitle>Other ways in</SectionTitle>
      <Button label="Enter address manually" onPress={() => router.push('/manual')} />

      {/* Demo mode is for whoever signs the app off, not for operators. It is
          reached by long-pressing the version line below rather than by a
          button: a reviewer can be told how in one sentence, and nobody using
          this at a show will ever find it by accident and wonder why their
          workspace is full of machines that do not exist. */}
      <DemoUnlock />
    </ScrollScreen>
  );
}

/**
 * The version line, and the way in to demo mode.
 *
 * A long press rather than a tap count: it is a single deliberate gesture, it
 * cannot be reached by mistake, and it is one sentence to explain in review
 * notes. The haptic on unlock is the only feedback — there is no visible hint,
 * which is the point.
 */
function DemoUnlock() {
  const [Unlocked, SetUnlocked] = useState(false);
  const Version = Constants.expoConfig?.version ?? '';

  if (Unlocked) {
    return (
      <>
        <Button
          label="Open demo workspace"
          onPress={() => {
            Session.startDemo();
            router.push('/(connected)/workspace');
          }}
        />
        <Text style={Styles.Version}>Demo mode · no server, canned data</Text>
      </>
    );
  }

  return (
    <Pressable
      onLongPress={() => {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        SetUnlocked(true);
      }}
      delayLongPress={1200}
      // Deliberately not announced as a button: it is a version label, and to
      // anyone who has not been told otherwise that is all it is.
      accessibilityRole="text"
    >
      <Text style={Styles.Version}>ShowTrak Remote {Version}</Text>
    </Pressable>
  );
}

const Styles = StyleSheet.create({
  Version: {
    color: Colours.TextFaint,
    fontSize: FontSize.Caption,
    textAlign: 'center',
    paddingVertical: Spacing.Medium,
  },
  Searching: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Medium,
  },
  SearchingText: {
    color: Colours.Text,
    fontSize: FontSize.Body,
    fontWeight: '600',
  },
});
