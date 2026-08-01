// Root layout.
//
// Owns two things no individual screen can: the global dark theme, and the
// keep-awake that stops the phone sleeping while a session is live. An operator
// watching a status grid through a cue is not touching the screen, and a phone
// that blanks itself mid-show is a phone they stop trusting.

import { useEffect } from 'react';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useSession } from '../src/state/hooks';
import { Backdrop } from '../src/ui/backdrop';
import { Colours, NavigationColours } from '../src/ui/theme';

const KEEP_AWAKE_TAG = 'showtrak-session';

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
              headerStyle: { backgroundColor: 'rgba(12, 9, 28, 0.92)' },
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
