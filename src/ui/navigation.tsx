// Navigation chrome shared by every stack: the Portal app's header.

import { Alert, StyleSheet, View } from 'react-native';

import { Session } from '../state/session';
import { useTheme } from './theme';

/**
 * The header every stack in the app uses, as the Portal app draws it: the bar's
 * own translucent colour and a hairline under it, a plain chevron for back.
 */
export function useHeaderOptions() {
  const T = useTheme();
  return {
    headerTransparent: true,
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
    headerShadowVisible: false,
    headerTintColor: T.Text,
    headerTitleStyle: { color: T.Text, fontWeight: '700' as const },
    headerBackButtonDisplayMode: 'minimal' as const,
    contentStyle: { backgroundColor: 'transparent' },
    animation: 'slide_from_right' as const,
  };
}

/**
 * Leave the server, after asking. Title only: disconnecting is reversible in two
 * taps and the device stays paired, so there is nothing the operator needs told.
 */
export function ConfirmDisconnect() {
  Alert.alert('Are you sure you want to disconnect?', undefined, [
    { text: 'Cancel', style: 'cancel' },
    {
      // Ends the session and nothing else. The connected layout watches the
      // status and owns the navigation.
      text: 'Disconnect',
      style: 'destructive',
      onPress: () => Session.disconnect(),
    },
  ]);
}
