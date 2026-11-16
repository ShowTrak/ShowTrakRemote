// The workspace's peer destinations, as the ShowTrak Portal app lays out a
// show: Home for the state of the room at a glance, Clients for every machine,
// Show for the controls that affect everyone.
//
// The header is the same on all three: a round back button that leaves the
// server, the server's name, and the mode. Mode is in the header rather than on
// any one screen because SHOW and EDIT are not a preference — half of what the
// app may do hinges on which one the server is in, and an operator who thinks
// they are in EDIT while the server is in SHOW will conclude the app is ignoring
// them.

import { useCallback } from 'react';
import { Tabs, useFocusEffect } from 'expo-router';
import { BackHandler, Platform, StyleSheet, View, type ColorValue } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMode, useSession } from '../../../src/state/hooks';
import { AlertBell } from '../../../src/ui/alerts';
import { BackButton, type IconName } from '../../../src/ui/components';
import { ConfirmDisconnect } from '../../../src/ui/navigation';
import { ModePill } from '../../../src/ui/status';
import { Spacing, useTheme } from '../../../src/ui/theme';

export default function WorkspaceTabs() {
  const T = useTheme();
  const Mode = useMode();
  const { server } = useSession();
  const Insets = useSafeAreaInsets();

  // Android's hardware back from any tab means what the header's back button
  // means: leave the server. Without this it would pop the whole shell off the
  // root stack and leave the session running behind the server list. Only while
  // the tabs are on top — a client screen above them pops itself.
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') return;
      const Subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        ConfirmDisconnect();
        return true;
      });
      return () => Subscription.remove();
    }, [])
  );

  const Icon =
    (name: IconName) =>
    ({ color, size }: { color: ColorValue; size: number }) => (
      <MaterialCommunityIcons name={name} color={color as string} size={size} />
    );

  return (
    <Tabs
      screenOptions={{
        headerTransparent: true,
        // Tall enough for the round back button with room above and below; the
        // default bar clips it against the bottom border.
        headerStyle: { height: Insets.top + 56 },
        headerBackground: () => (
          <View
            style={{
              flex: 1,
              backgroundColor: T.Tab,
              borderBottomWidth: StyleSheet.hairlineWidth,
              borderBottomColor: T.Border,
            }}
          />
        ),
        headerTitle: server?.name || 'Workspace',
        headerTitleStyle: { color: T.Text, fontWeight: '700' },
        headerTitleAlign: 'center',
        headerLeft: () => (
          <View style={{ paddingLeft: Spacing.Large }}>
            <BackButton label="Disconnect from this server" onPress={ConfirmDisconnect} />
          </View>
        ),
        headerRight: () => (
          <View
            style={{
              paddingRight: Spacing.Large,
              flexDirection: 'row',
              alignItems: 'center',
              gap: Spacing.Small,
            }}
          >
            <AlertBell />
            <ModePill mode={Mode} />
          </View>
        ),
        headerTintColor: T.Text,
        tabBarActiveTintColor: T.Accent,
        tabBarInactiveTintColor: T.TextMuted,
        tabBarStyle: {
          backgroundColor: T.Tab,
          borderTopColor: T.Border,
          // Safe areas are not symmetric in landscape, so pad each side by its own.
          paddingLeft: Insets.left,
          paddingRight: Insets.right,
        },
        sceneStyle: { backgroundColor: 'transparent' },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{ tabBarLabel: 'Home', tabBarIcon: Icon('home-variant-outline') }}
      />
      <Tabs.Screen
        name="clients"
        options={{ tabBarLabel: 'Clients', tabBarIcon: Icon('monitor-multiple') }}
      />
      <Tabs.Screen
        name="show"
        options={{ tabBarLabel: 'Show', tabBarIcon: Icon('tune-variant') }}
      />
    </Tabs>
  );
}
