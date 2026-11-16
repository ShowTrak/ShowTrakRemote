// The connected shell.
//
// A stack whose root is the tab bar — Home, Clients, Show, as the ShowTrak
// Portal app gives a show its peer destinations — with the screens you drill
// into pushed on top: a client, the group list. Tabs are for places you switch
// between; a client is somewhere you go and come back from, so it gets the
// stack and the back gesture.
//
// One thing lives here rather than on any screen, because it must be true on
// all of them: the stale banner. Full-width and loud, because mode is a fact
// about the server but stale means everything on screen may be wrong. A status
// list that is confidently, silently out of date is the most dangerous thing
// this app can show, so it outranks the content.

import { useEffect } from 'react';
import { Stack, router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AlertToast } from '../../src/ui/alerts';
import { ConnectionErrorMessage } from '../../src/lib/wording';
import { useSession } from '../../src/state/hooks';
import { Session } from '../../src/state/session';
import { StaleBanner } from '../../src/ui/components';
import { useHeaderOptions } from '../../src/ui/navigation';

export default function ConnectedLayout() {
  const { status, stale, errorMessage } = useSession();
  const Insets = useSafeAreaInsets();
  const Header = useHeaderOptions();

  // ONE owner for leaving. Every path that ends a session — the back button, a
  // pairing revoked at the desk, a cold start into this route with nothing
  // behind it — does the same thing: end the session. This effect notices and
  // navigates. Nothing else navigates away from here.
  //
  // `dismissTo` rather than `back`: from inside the tabs, back would only move
  // to the previous tab. dismissTo pops the whole shell off the root stack back
  // to the server list, or replaces onto it when there is nothing beneath (a
  // cold start straight into this route).
  //
  // The navigator stays mounted while idle — rendering null or a <Redirect>
  // instead would unmount it and drop the very navigation this effect is
  // dispatching.
  useEffect(() => {
    if (status === 'revoked') {
      // Terminal: end it, and let the idle pass below do the navigating.
      Session.disconnect();
      return;
    }
    if (status !== 'idle') return;
    router.dismissTo('/');
  }, [status]);

  return (
    <View style={Styles.Shell}>
      {stale ? (
        <>
          <View style={{ height: Insets.top }} />
          <StaleBanner
            message={
              status === 'reconnecting'
                ? 'Reconnecting — showing last known state'
                : ConnectionErrorMessage(errorMessage)
            }
          />
        </>
      ) : null}
      {/* While the banner is up it already sits below the status bar, so the
          screens under it must not leave room for the status bar again: their
          headers read the top inset, and would otherwise add it a second time.
          The native stack header takes its inset from the system, which sees
          the same thing. */}
      <SafeAreaInsetsContext.Provider value={stale ? { ...Insets, top: 0 } : Insets}>
        <Stack screenOptions={Header}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Workspace' }} />
          <Stack.Screen name="client/[slug]" options={{ title: 'Client' }} />
          <Stack.Screen name="groups" options={{ title: 'Groups and tags' }} />
          <Stack.Screen name="group/[id]" options={{ title: 'Group' }} />
          <Stack.Screen name="tag/[id]" options={{ title: 'Tag' }} />
          <Stack.Screen name="alerts" options={{ title: 'Alerts' }} />
          <Stack.Screen name="alert-rules" options={{ title: 'Alert rules' }} />
          <Stack.Screen name="alert-rule/[id]" options={{ title: 'Alert rule' }} />
        </Stack>
        {/* Over every screen, so an alert is seen whichever one is open. */}
        <AlertToast />
      </SafeAreaInsetsContext.Provider>
    </View>
  );
}

const Styles = StyleSheet.create({
  Shell: {
    flex: 1,
  },
});
