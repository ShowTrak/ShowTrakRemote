// Root layout.
//
// Owns two things no individual screen can: the global dark theme, and the
// keep-awake that stops the phone sleeping while a session is live. An operator
// watching a status grid through a cue is not touching the screen, and a phone
// that blanks itself mid-show is a phone they stop trusting.

import { useEffect, useState } from 'react';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as SplashScreen from 'expo-splash-screen';
import { Platform, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useSession } from '../src/state/hooks';
import { Backdrop } from '../src/ui/backdrop';
import { BootScreen } from '../src/ui/boot';
import { ReadHistory } from '../src/lib/history';
import { Colours, NavigationColours } from '../src/ui/theme';

const KEEP_AWAKE_TAG = 'showtrak-session';

// Hold the native splash until the app has something real to show. Failing is
// harmless — it only means the splash hides on its own schedule — so the promise
// is deliberately swallowed rather than allowed to reject at module scope.
void SplashScreen.preventAutoHideAsync().catch(() => {});

/**
 * Wait until the first screen would be worth looking at.
 *
 * Stored history is the thing worth waiting for: it decides whether the operator
 * sees their usual server immediately or an empty list that fills in a moment
 * later. The second read looks like "no servers", which is the worst possible
 * first impression for an app whose entire job is finding servers.
 *
 * Capped, because storage on a cold boot is occasionally slow and a splash that
 * never lifts is worse than a list that arrives late.
 */
const BOOT_TIMEOUT_MS = 2500;

function useBootReady(): boolean {
  const [Ready, SetReady] = useState(false);

  useEffect(() => {
    let Cancelled = false;
    const Finish = () => {
      if (Cancelled) return;
      Cancelled = true;
      SetReady(true);
      void SplashScreen.hideAsync().catch(() => {});
    };

    const Timer = setTimeout(Finish, BOOT_TIMEOUT_MS);
    void ReadHistory()
      .catch(() => [])
      .then(() => {
        clearTimeout(Timer);
        Finish();
      });

    return () => {
      Cancelled = true;
      clearTimeout(Timer);
    };
  }, []);

  return Ready;
}

function KeepAwakeWhileConnected() {
  const { status } = useSession();
  const Live = status === 'connected' || status === 'reconnecting';

  useEffect(() => {
    if (!Live) return;
    void activateKeepAwakeAsync(KEEP_AWAKE_TAG);
    // Released when the session ends rather than left on: holding the screen
    // awake after the operator has walked away is a flat battery before the
    // next show.
    return () => {
      try {
        deactivateKeepAwake(KEEP_AWAKE_TAG);
      } catch {
        /* intentional: releasing a tag that already lapsed is not an error */
      }
    };
  }, [Live]);

  return null;
}

const Styles = StyleSheet.create({
  Root: {
    flex: 1,
    backgroundColor: Colours.Background,
  },
});

export default function RootLayout() {
  const Ready = useBootReady();

  if (!Ready) {
    return (
      <SafeAreaProvider>
        <StatusBar style="light" />
        <BootScreen />
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <KeepAwakeWhileConnected />
      <View style={Styles.Root}>
        <Backdrop />
        <ThemeProvider
          value={{ ...DarkTheme, colors: { ...DarkTheme.colors, ...NavigationColours } }}
        >
          <Stack
            screenOptions={{
              // Native header and transitions — the chrome is the platform's, the
              // workspace inside it is ShowTrak's (PLAN.md §8.8).
              //
              // On iOS the header is transparent over a system blur and the title
              // is a large title that collapses on scroll. Both come free from the
              // platform and are most of what makes a screen read as an iOS app
              // rather than a styled canvas; faking either is exactly the
              // "website in a wrapper" impression the plan warns against.
              ...Platform.select({
                ios: {
                  headerLargeTitle: true,
                  headerTransparent: true,
                  headerBlurEffect: 'systemChromeMaterialDark' as const,
                  headerShadowVisible: false,
                  headerLargeTitleShadowVisible: false,
                  headerLargeStyle: { backgroundColor: 'transparent' },
                },
                default: {
                  headerStyle: { backgroundColor: 'rgba(12, 9, 28, 0.92)' },
                },
              }),
              headerTintColor: Colours.Text,
              headerTitleStyle: { fontWeight: '700' },
              contentStyle: { backgroundColor: 'transparent' },
              animation: 'slide_from_right',
            }}
          >
            <Stack.Screen name="index" options={{ title: 'ShowTrak Remote' }} />
            <Stack.Screen name="manual" options={{ title: 'Enter Address' }} />
            <Stack.Screen name="pair" options={{ title: 'Pair' }} />
            <Stack.Screen name="(connected)" options={{ headerShown: false }} />
          </Stack>
        </ThemeProvider>
      </View>
    </SafeAreaProvider>
  );
}
