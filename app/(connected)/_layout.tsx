// The connected shell.
//
// Two things live here rather than on any single tab, because they must be true
// on every screen at once:
//
//   The mode banner. SHOW and EDIT are not a preference — half the app's
//   capabilities hinge on which one the server is in, and an operator who thinks
//   they are in EDIT while the server is in SHOW will conclude the app is
//   ignoring them. It is colour-coded and always visible.
//
//   The stale banner. The instant a session drops, everything on screen becomes
//   last-known rather than live. A status grid that is confidently, silently
//   wrong is the most dangerous thing this app can show, so the warning outranks
//   the content.

import { useEffect } from 'react';
import { Redirect, Tabs, router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMode, useSession } from '../../src/state/hooks';
import { Session } from '../../src/state/session';
import { StaleBanner } from '../../src/ui/components';
import { Colours, FontSize, Spacing } from '../../src/ui/theme';

function ModeBanner({ demo }: { demo: boolean }) {
  const Mode = useMode();
  const Live = Mode === 'SHOW';
  return (
    <View style={[Styles.ModeBanner, { backgroundColor: Live ? Colours.Show : Colours.Edit }]}>
      <Text style={Styles.ModeText}>
        {Live ? 'SHOW MODE' : 'EDIT MODE'}
        {demo ? ' · DEMO' : ''}
      </Text>
    </View>
  );
}

export default function ConnectedLayout() {
  const { status, stale, demo, errorMessage } = useSession();
  const Insets = useSafeAreaInsets();

  // A revoked device can never reconnect, so bounce out rather than sitting on a
  // grid that will never update again.
  useEffect(() => {
    if (status !== 'revoked') return;
    Session.disconnect();
    router.replace('/');
  }, [status]);

  if (status === 'idle') return <Redirect href="/" />;

  return (
    <View style={Styles.Shell}>
      <View style={{ height: Insets.top, backgroundColor: Colours.Surface }} />
      <ModeBanner demo={demo} />
      {stale ? (
        <StaleBanner
          message={
            status === 'reconnecting'
              ? 'Reconnecting — showing last known state'
              : errorMessage || 'Not connected — showing last known state'
          }
        />
      ) : null}
      <Tabs
        screenOptions={{
          headerStyle: { backgroundColor: Colours.Surface },
          headerTintColor: Colours.Text,
          headerTitleStyle: { fontWeight: '700' },
          tabBarStyle: {
            backgroundColor: Colours.Surface,
            borderTopColor: Colours.Border,
          },
          tabBarActiveTintColor: Colours.Accent,
          tabBarInactiveTintColor: Colours.TextMuted,
          sceneStyle: { backgroundColor: Colours.Background },
        }}
      >
        <Tabs.Screen name="clients" options={{ title: 'Clients' }} />
        <Tabs.Screen name="groups" options={{ title: 'Groups' }} />
        <Tabs.Screen name="scripts" options={{ title: 'Scripts' }} />
        <Tabs.Screen name="show" options={{ title: 'Show' }} />
        {/* Detail screens are routed to, not tabbed to. */}
        <Tabs.Screen name="client/[slug]" options={{ href: null, title: 'Client' }} />
      </Tabs>
    </View>
  );
}

const Styles = StyleSheet.create({
  Shell: {
    flex: 1,
    backgroundColor: Colours.Background,
  },
  ModeBanner: {
    paddingVertical: Spacing.Tight + 2,
    alignItems: 'center',
  },
  ModeText: {
    color: '#0b0b0f',
    fontSize: FontSize.Caption,
    fontWeight: '800',
    letterSpacing: 1.6,
  },
});
