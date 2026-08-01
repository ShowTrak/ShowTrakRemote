// The connected shell.
//
// Two things live here rather than on any single tab, because they must be true
// on every screen at once:
//
//   The mode indicator. SHOW and EDIT are not a preference — half the app's
//   capabilities hinge on which one the server is in, and an operator who thinks
//   they are in EDIT while the server is in SHOW will conclude the app is
//   ignoring them. It used to be a full-width banner, which spent a strip of a
//   phone screen on something that changes a few times a night; it is now a pill
//   in the header, which is where iOS puts persistent status.
//
//   The stale banner. That one STAYS full-width, and the asymmetry is
//   deliberate: mode is a fact about the server, but stale means everything on
//   screen may be wrong. A status grid that is confidently, silently out of date
//   is the most dangerous thing this app can show, so it outranks the content.

import { useEffect } from 'react';
import { Redirect, Tabs, router } from 'expo-router';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';

import { useMode, useSession } from '../../src/state/hooks';
import { Session } from '../../src/state/session';
import { StaleBanner } from '../../src/ui/components';
import { Backdrop } from '../../src/ui/backdrop';
import { Colours, Radius, Spacing } from '../../src/ui/theme';

/**
 * The mode pill, shown in every tab's header.
 *
 * Colour-coded rather than worded alone, because the operator is reading this at
 * a glance from a distance: green means the show is running and nothing can be
 * edited, orange means the workspace is open.
 */
function ModePill({ demo }: { demo: boolean }) {
  const Mode = useMode();
  const Live = Mode === 'SHOW';
  return (
    <View style={Styles.PillRow}>
      {demo ? (
        <View style={[Styles.Pill, Styles.DemoPill]}>
          <Text style={Styles.PillText}>DEMO</Text>
        </View>
      ) : null}
      <View style={[Styles.Pill, { backgroundColor: Live ? Colours.Show : Colours.Edit }]}>
        <Text style={Styles.PillText}>{Live ? 'SHOW' : 'EDIT'}</Text>
      </View>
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
      {stale ? (
        <>
          <View style={{ height: Insets.top }} />
          <StaleBanner
            message={
              status === 'reconnecting'
                ? 'Reconnecting — showing last known state'
                : errorMessage || 'Not connected — showing last known state'
            }
          />
        </>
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
          headerRight: () => <ModePill demo={demo} />,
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
        {/* Ionicons because it ships both an iOS-flavoured and a filled variant
            of every glyph, so the same names give SF-Symbol-ish shapes on iOS
            and Material-ish weight on Android without a per-platform table. */}
        <Tabs.Screen
          name="clients"
          options={{
            title: 'Clients',
            tabBarIcon: ({ color, size, focused }) => (
              <Ionicons name={focused ? 'grid' : 'grid-outline'} size={size} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="groups"
          options={{
            title: 'Groups',
            tabBarIcon: ({ color, size, focused }) => (
              <Ionicons name={focused ? 'layers' : 'layers-outline'} size={size} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="scripts"
          options={{
            title: 'Scripts',
            tabBarIcon: ({ color, size, focused }) => (
              <Ionicons
                name={focused ? 'terminal' : 'terminal-outline'}
                size={size}
                color={color}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="show"
          options={{
            title: 'Show',
            tabBarIcon: ({ color, size, focused }) => (
              <Ionicons name={focused ? 'options' : 'options-outline'} size={size} color={color} />
            ),
          }}
        />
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
  PillRow: {
    flexDirection: 'row',
    gap: Spacing.Tight + 2,
    paddingRight: Spacing.Medium,
  },
  Pill: {
    borderRadius: Radius.Large,
    paddingHorizontal: Spacing.Small,
    paddingVertical: 2,
  },
  DemoPill: {
    backgroundColor: Colours.TextFaint,
  },
  PillText: {
    color: '#0b0b0f',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
  },
});
