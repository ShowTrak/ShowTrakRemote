// Root layout.
//
// Owns two things no individual screen can: the theme (dark or light, following
// the system, in the ShowTrak Portal app's palette), and the keep-awake that stops the phone sleeping while a session is live. An operator
// watching a status grid through a cue is not touching the screen, and a phone
// that blanks itself mid-show is a phone they stop trusting.

import { useEffect, useState } from 'react';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as SplashScreen from 'expo-splash-screen';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useSession } from '../src/state/hooks';
import { Backdrop } from '../src/ui/backdrop';
import { BootScreen } from '../src/ui/boot';
import { ReadHistory } from '../src/lib/history';
import { useHeaderOptions } from '../src/ui/navigation';
import { ThemeContext, useSystemPalette, useTheme } from '../src/ui/theme';

const KEEP_AWAKE_TAG = 'showtrak-session';

// Hold the native splash until the app has something real to show. Failing is
// harmless - it only means the splash hides on its own schedule - so the promise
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

function ThemedStack() {
  const T = useTheme();
  const Header = useHeaderOptions();
  const Navigation = T.scheme === 'dark' ? DarkTheme : DefaultTheme;

  return (
    <ThemeProvider
      value={{
        ...Navigation,
        colors: {
          ...Navigation.colors,
          // Transparent so the backdrop painted behind the navigator shows
          // through. The navigator otherwise paints its own opaque card behind
          // every screen, covering it.
          background: 'transparent',
          card: T.Tab,
          text: T.Text,
          border: T.Border,
          primary: T.Accent,
          notification: T.Danger,
        },
      }}
    >
      <View style={[StyleSheet.absoluteFill, { backgroundColor: T.Background }]}>
        <Backdrop />
        <StatusBar style={T.scheme === 'dark' ? 'light' : 'dark'} />
        <Stack screenOptions={Header}>
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="manual" options={{ title: 'Enter address' }} />
          <Stack.Screen name="pair" options={{ title: 'Pair' }} />
          <Stack.Screen name="(connected)" options={{ headerShown: false }} />
        </Stack>
      </View>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  const Ready = useBootReady();
  // The Portal app's palette for the system's current appearance. Read here,
  // once, and handed down, so every screen switches together when the phone
  // changes between light and dark.
  const Palette = useSystemPalette();

  return (
    <ThemeContext.Provider value={Palette}>
      <SafeAreaProvider>
        {Ready ? (
          <>
            <KeepAwakeWhileConnected />
            <ThemedStack />
          </>
        ) : (
          <>
            <StatusBar style={Palette.scheme === 'dark' ? 'light' : 'dark'} />
            <BootScreen />
          </>
        )}
      </SafeAreaProvider>
    </ThemeContext.Provider>
  );
}
