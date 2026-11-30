// Discovery - the first screen, and the one that decides whether the app feels
// like it works.
//
// Three ways in, in the order they are actually useful:
//
//   Remembered servers first. The server you used last is almost always the one
//   you want next, and reconnecting to it needs no typing at all - the device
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
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
import {
  Button,
  Card,
  Confirm,
  IconButton,
  IconDisc,
  ListCard,
  ListRow,
  Muted,
  ScrollScreen,
  SectionTitle,
} from '../src/ui/components';
import { FontSize, Spacing, useTheme } from '../src/ui/theme';

export default function DiscoverScreen() {
  const T = useTheme();
  const Insets = useSafeAreaInsets();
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
      router.push('/home');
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

  // A remembered server that discovery has also just found is one row, not two -
  // and the discovered copy wins, because its address is current.
  const DiscoveredIdentities = new Set(Discovered.map((Server) => Server.identity));
  const HistoryOnly = History.filter((Entry) => !DiscoveredIdentities.has(Entry.identity));

  return (
    <ScrollScreen>
      {/* The brand, as the Portal app's sign-in page opens with it. The header
          is hidden here, so on Android the status bar has to be cleared by hand;
          iOS insets the scroll view past it already. */}
      <View style={[Styles.Hero, Platform.OS === 'android' && { paddingTop: Insets.top }]}>
        <Image
          source={require('../assets/icon.png')}
          style={Styles.Logo}
          accessibilityIgnoresInvertColors
        />
        <Text style={[Styles.Wordmark, { color: T.Text }]}>ShowTrak Remote</Text>
        <Muted style={Styles.Tagline}>Your ShowTrak workspace, in your pocket.</Muted>
      </View>

      <SectionTitle>On this network</SectionTitle>
      {Discovered.length > 0 ? (
        <>
          <ListCard>
            {Discovered.map((Server, Index) => (
              <ListRow
                key={Server.identity}
                title={Server.name}
                subtitle={DescribeServer(Server)}
                left={
                  <IconDisc
                    name="server-network"
                    colour={Server.sdkEnabled ? T.Status.ONLINE : T.Status.OFFLINE}
                  />
                }
                onPress={() => void Open(Server)}
                last={Index === Discovered.length - 1}
              />
            ))}
          </ListCard>
          {Discovered.map((Server) =>
            !Server.sdkEnabled ? (
              <Muted key={`${Server.identity}:sdk`} style={Styles.Note}>
                {Server.name}: the control API is switched off on this server, so it will refuse a
                connection. Enable it in Settings on the server.
              </Muted>
            ) : !Server.pairingEnabled && !History.some((E) => E.identity === Server.identity) ? (
              <Muted key={`${Server.identity}:pairing`} style={Styles.Note}>
                {Server.name} is not accepting new devices. Turn on “Allow ShowTrak Remote Pairing”
                in its Settings.
              </Muted>
            ) : null
          )}
        </>
      ) : (
        <Card>
          <View style={Styles.Searching}>
            {Searched ? (
              <IconDisc name="access-point-off" colour={T.TextMuted} />
            ) : (
              <ActivityIndicator color={T.Accent} />
            )}
            <Text style={[Styles.SearchingText, { color: T.Text }]}>
              {Searched ? 'No servers found' : 'Looking for servers…'}
            </Text>
          </View>
          {Searched ? <Muted>{EmptyDiscoveryHint()}</Muted> : null}
        </Card>
      )}

      {HistoryOnly.length > 0 ? (
        <>
          <SectionTitle>Recent</SectionTitle>
          <ListCard>
            {HistoryOnly.map((Entry, Index) => (
              <ListRow
                key={Entry.identity}
                title={Entry.name}
                subtitle={`${Entry.lastHost}:${Entry.lastPort} · last used ${RelativeTime(Entry.lastConnectedAt)}`}
                left={<IconDisc name="history" colour={T.Accent} />}
                onPress={() =>
                  void Open({
                    identity: Entry.identity,
                    name: Entry.name,
                    host: Entry.lastHost,
                    port: Entry.lastPort,
                  })
                }
                chevron={false}
                last={Index === HistoryOnly.length - 1}
                right={
                  <IconButton
                    icon="trash-can-outline"
                    label={`Forget ${Entry.name}`}
                    color={T.TextMuted}
                    onPress={() =>
                      Confirm(
                        {
                          title: `Forget ${Entry.name}?`,
                          message:
                            'This device will be unpaired locally and will need the workspace PIN to connect again.',
                          confirmLabel: 'Forget',
                        },
                        () => void Forget(Entry.identity),
                        true
                      )
                    }
                  />
                }
              />
            ))}
          </ListCard>
        </>
      ) : null}

      <SectionTitle>Other ways in</SectionTitle>
      <Button
        label="Enter address manually"
        icon="keyboard-outline"
        onPress={() => router.push('/manual')}
      />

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
 * notes. The haptic on unlock is the only feedback - there is no visible hint,
 * which is the point.
 */
function DemoUnlock() {
  const T = useTheme();
  const [Unlocked, SetUnlocked] = useState(false);
  const Version = Constants.expoConfig?.version ?? '';

  if (Unlocked) {
    return (
      <>
        <Button
          label="Open demo workspace"
          icon="flask-outline"
          onPress={() => {
            Session.startDemo();
            router.push('/home');
          }}
        />
        <Text style={[Styles.Version, { color: T.TextFaint }]}>
          Demo mode · no server, canned data
        </Text>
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
      <Text style={[Styles.Version, { color: T.TextFaint }]}>ShowTrak Remote {Version}</Text>
    </Pressable>
  );
}

const Styles = StyleSheet.create({
  Hero: {
    alignItems: 'center',
    gap: Spacing.Small,
    paddingTop: Spacing.XLarge,
    paddingBottom: Spacing.Medium,
  },
  Logo: {
    width: 76,
    height: 76,
    borderRadius: 18,
    marginBottom: Spacing.Tight,
  },
  Wordmark: {
    fontSize: FontSize.Display,
    fontWeight: '800',
  },
  Tagline: {
    textAlign: 'center',
  },
  Note: {
    paddingHorizontal: Spacing.Small,
  },
  Version: {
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
    fontSize: FontSize.Body,
    fontWeight: '600',
  },
});
