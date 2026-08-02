// The connected shell.
//
// A stack, not a tab bar. The app has one screen worth of workspace and
// everything else is something you drill into and come back from — a client, the
// workspace controls. Tabs are for peer destinations you switch between; using
// them for a hierarchy means the back gesture does nothing on three screens out
// of four, and the operator learns not to trust it.
//
// Which leaves the stack doing what it is for: push a client, swipe back. The
// root's back button leaves the server entirely, because on a phone "back from
// the workspace" has exactly one sensible meaning.
//
// Two things live here rather than on any screen, because they must be true on
// all of them:
//
//   The mode pill. SHOW and EDIT are not a preference — half the app's
//   capabilities hinge on which one the server is in, and an operator who thinks
//   they are in EDIT while the server is in SHOW will conclude the app is
//   ignoring them.
//
//   The stale banner. Full-width and loud, and the asymmetry against the pill is
//   deliberate: mode is a fact about the server, but stale means everything on
//   screen may be wrong. A status grid that is confidently, silently out of date
//   is the most dangerous thing this app can show, so it outranks the content.

import { useEffect } from 'react';
import { Stack, router } from 'expo-router';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMode, useSession } from '../../src/state/hooks';
import { Session } from '../../src/state/session';
import { StaleBanner } from '../../src/ui/components';
import { Backdrop } from '../../src/ui/backdrop';
import { Colours, Radius, Spacing } from '../../src/ui/theme';

/**
 * The mode pill.
 *
 * Colour-coded rather than worded alone, because it is read at a glance from a
 * distance: green means the show is running and nothing can be edited, orange
 * means the workspace is open.
 */
export function ModePill({ demo }: { demo: boolean }) {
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
  const { status, stale, errorMessage } = useSession();
  const Insets = useSafeAreaInsets();

  // ONE owner for leaving. Every path that ends a session — the back button, a
  // pairing revoked at the desk, a cold start into this route with nothing
  // behind it — does the same thing: end the session. This effect notices and
  // navigates. Nothing else navigates away from here.
  //
  // Two bugs met at this line, and the second is the one worth remembering.
  //
  // The workspace screen was `(connected)/index.tsx`. A route GROUP adds no path
  // segment, so that file answered to `/` — the same path as `app/index.tsx`.
  // `router.replace('/')` was therefore ambiguous and could land straight back
  // on the workspace it was trying to leave, which is exactly what it did: the
  // confirmation appeared, and nothing happened. It is now `workspace.tsx`, so
  // `/` means one thing.
  //
  // And leaving used to be split between two owners — the button called
  // `Session.disconnect()` AND `router.replace('/')`, while this layout returned
  // `<Redirect href="/" />` as soon as the status went idle. Two navigations
  // from one tick, with the layout tearing its own navigator down underneath
  // both. Harmless on its own, but it made the first bug much harder to see.
  //
  // The navigator therefore stays mounted here even while idle — rendering null
  // or a <Redirect> instead would unmount it and drop the very navigation this
  // effect is dispatching. One frame of an empty grid on the way out is the
  // price, and it is not visible.
  useEffect(() => {
    if (status === 'revoked') {
      // Terminal: end it, and let the idle pass below do the navigating.
      Session.disconnect();
      return;
    }
    if (status !== 'idle') return;
    // Pop back to the server list rather than replacing onto it. The usual way
    // in is a push from that list, so `back()` returns to the entry already
    // there; `replace` would leave a SECOND copy stacked under it, which the
    // server list then draws a back button to — a button pointing at itself.
    // `replace` is still the fallback for the case with nothing behind us, such
    // as a cold start straight into this route.
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [status]);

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
      <Stack
        screenOptions={{
          // Native chrome, ShowTrak workspace inside it (PLAN.md §8.8). On iOS
          // the bar is transparent over a system blur so content scrolls under
          // frosted glass — which is most of what makes a screen read as an iOS
          // app rather than a styled canvas.
          //
          // Anything that is not itself a scroll view has to inset past that
          // transparent bar by hand; see the workspace, which pins its tag
          // filter as a sticky row INSIDE the scroll view for exactly this
          // reason.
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
          // The large title does NOT inherit headerTintColor — it takes the
          // system label colour, which is black, which is invisible against a
          // dark blur. Without this the detail screens render a 250pt band with
          // no title in it.
          headerLargeTitleStyle: { color: Colours.Text },
          headerLargeStyle: { backgroundColor: 'transparent' },
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: 'transparent' },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="workspace" />
        {/* A large title on the client screen only. It is the one screen you
            arrive at knowing which machine you asked for and wanting it
            confirmed in something bigger than a nav bar, and it collapses as
            soon as you scroll into the fields. The workspace keeps its compact
            bar because a grid needs the height, and settings because its own
            first section already says which server it is. */}
        <Stack.Screen
          name="client/[slug]"
          options={{ title: 'Client', headerLargeTitle: Platform.OS === 'ios' }}
        />
        <Stack.Screen name="settings" options={{ title: 'Workspace' }} />
        <Stack.Screen name="groups" options={{ title: 'Groups' }} />
      </Stack>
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
    alignItems: 'center',
    gap: Spacing.Tight + 2,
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
