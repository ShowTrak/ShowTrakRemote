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
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BlurView } from 'expo-blur';

import { useMode, useSession } from '../../src/state/hooks';
import { Session } from '../../src/state/session';
import { StaleBanner } from '../../src/ui/components';
import { Backdrop } from '../../src/ui/backdrop';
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
      {/* Painted once, behind everything. The Web UI's radial indigo is the
          single most recognisable thing about a ShowTrak screen; every surface
          above it is translucent so it shows through rather than being covered
          by a stack of opaque cards. */}
      <Backdrop />
      <View style={{ height: Insets.top }} />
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
          ...Platform.select({
            ios: {
              headerTransparent: true,
              headerBlurEffect: 'systemChromeMaterialDark' as const,
              headerShadowVisible: false,
            },
            default: {
              headerStyle: { backgroundColor: 'rgba(12, 9, 28, 0.92)' },
            },
          }),
          headerTintColor: Colours.Text,
          headerTitleStyle: { fontWeight: '700' },
          // The tab bar stays native: platform blur, platform metrics. A
          // web-styled nav bar on a phone reads as a website in a wrapper.
          //
          // Transparent on iOS so the system blur behind it does the work —
          // content scrolling under a frosted bar is a large part of what makes
          // an app feel like it belongs on the device.
          tabBarStyle: Platform.select({
            ios: {
              position: 'absolute' as const,
              backgroundColor: 'transparent',
              borderTopWidth: 0,
            },
            default: { backgroundColor: 'rgba(12, 9, 28, 0.92)', borderTopColor: Colours.Border },
          }),
          tabBarBackground: () =>
            Platform.OS === 'ios' ? (
              <BlurView
                tint="systemChromeMaterialDark"
                intensity={80}
                style={StyleSheet.absoluteFill}
              />
            ) : null,
          tabBarActiveTintColor: Colours.Accent,
          tabBarInactiveTintColor: Colours.TextMuted,
          // Transparent so the gradient below shows through every tab.
          sceneStyle: { backgroundColor: 'transparent' },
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
