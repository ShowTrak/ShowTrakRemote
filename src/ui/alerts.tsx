// How a ShowTrak alert reaches the operator: a toast over whatever screen is
// open, and a bell in the workspace header that counts what is still in the
// tray. The desk does the same with its toasts and alert drawer.

import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ShowTrakAlert } from '@showtrak/server-sdk';

import { Alerts, useAlertToast, useAlertTray } from '../state/alerts';
import type { IconName } from './components';
import { FontSize, Radius, Spacing, Tint, useTheme, type Palette } from './theme';

export function SeverityColour(T: Palette, severity: ShowTrakAlert['Severity']): string {
  switch (severity) {
    case 'error':
      return T.Danger;
    case 'warning':
      return T.Warning;
    case 'success':
      return T.Success;
    default:
      return T.Info;
  }
}

export function SeverityIcon(severity: ShowTrakAlert['Severity']): IconName {
  switch (severity) {
    case 'error':
      return 'alert-octagon';
    case 'warning':
      return 'alert';
    case 'success':
      return 'check-circle';
    default:
      return 'information';
  }
}

/** The newest alert, floating over the top of every connected screen. */
export function AlertToast() {
  const T = useTheme();
  const Toast = useAlertToast();
  const Insets = useSafeAreaInsets();
  if (!Toast) return null;
  const Colour = SeverityColour(T, Toast.Severity);
  return (
    <View pointerEvents="box-none" style={[Styles.ToastLayer, { top: Insets.top + Spacing.Small }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${Toast.Title}. ${Toast.Message}. Open alerts`}
        onPress={() => {
          Alerts.hideToast();
          router.push('/alerts');
        }}
        style={[
          Styles.Toast,
          { backgroundColor: T.Sheet, borderColor: Tint(Colour, 0.6), shadowColor: '#000' },
        ]}
      >
        <MaterialCommunityIcons name={SeverityIcon(Toast.Severity)} size={22} color={Colour} />
        <View style={{ flex: 1 }}>
          <Text style={[Styles.ToastTitle, { color: T.Text }]} numberOfLines={1}>
            {Toast.Title}
          </Text>
          {Toast.Message ? (
            <Text style={{ color: T.TextMuted, fontSize: FontSize.Small }} numberOfLines={2}>
              {Toast.Message}
            </Text>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Hide"
          hitSlop={10}
          onPress={() => Alerts.hideToast()}
        >
          <MaterialCommunityIcons name="close" size={18} color={T.TextMuted} />
        </Pressable>
      </Pressable>
    </View>
  );
}

/** The header bell: opens the tray, and counts what is in it. */
export function AlertBell() {
  const T = useTheme();
  const Tray = useAlertTray();
  const Count = Tray.length;
  const Worst = Tray.some((A) => A.Severity === 'error')
    ? T.Danger
    : Tray.some((A) => A.Severity === 'warning')
      ? T.Warning
      : T.Accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={Count ? `Alerts, ${Count} unread` : 'Alerts'}
      hitSlop={8}
      onPress={() => router.push('/alerts')}
      style={({ pressed }) => [
        Styles.Bell,
        { backgroundColor: T.Surface, borderColor: T.Border },
        pressed && { backgroundColor: T.SurfacePressed },
      ]}
    >
      <MaterialCommunityIcons
        name={Count ? 'bell-ring-outline' : 'bell-outline'}
        size={20}
        color={T.Text}
      />
      {Count ? (
        <View style={[Styles.Count, { backgroundColor: Worst }]}>
          <Text style={Styles.CountText}>{Count > 99 ? '99+' : Count}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const Styles = StyleSheet.create({
  ToastLayer: {
    position: 'absolute',
    left: Spacing.Large,
    right: Spacing.Large,
    alignItems: 'center',
    zIndex: 100,
  },
  Toast: {
    width: '100%',
    maxWidth: 520,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Medium,
    padding: Spacing.Medium,
    borderRadius: Radius.Large,
    borderWidth: 1,
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  ToastTitle: { fontWeight: '700', fontSize: FontSize.Body },
  Bell: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  Count: {
    position: 'absolute',
    top: -4,
    right: -6,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  CountText: { color: '#ffffff', fontSize: 11, fontWeight: '700' },
});
