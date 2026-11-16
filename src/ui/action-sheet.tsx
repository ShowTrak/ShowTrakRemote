// The actions sheet — the phone's version of the desktop's right-click menu.
//
// Built rather than delegated to ActionSheetIOS, for one reason that decides it:
// the desktop's menu gives every script its own colour, and operators navigate
// that menu by colour under pressure. A system action sheet is text only, so
// using one would drop the single feature that makes the menu fast.
//
// It behaves like a platform sheet in every other respect: slides from the
// bottom, dims and dismisses on a backdrop tap, respects the home indicator,
// and hands the hardware back button on Android the same meaning as the tap.

import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import type { Action } from '../lib/selection';
import type { IconName } from './components';
import { FontSize, MinTouchTarget, Radius, Spacing, Tint, useTheme } from './theme';

export function ActionSheet({
  visible,
  title,
  actions,
  onClose,
  onRun,
}: {
  visible: boolean;
  title: string;
  actions: Action[];
  onClose: () => void;
  /** Runs the action and reports what the server said. */
  onRun: (action: Action) => Promise<{ ok: boolean; detail: string }>;
}) {
  const T = useTheme();
  const Insets = useSafeAreaInsets();
  const [Busy, SetBusy] = useState<string | null>(null);

  const Run = async (action: Action) => {
    if (Busy) return;
    SetBusy(action.key);
    try {
      const Result = await onRun(action);
      await Haptics.notificationAsync(
        Result.ok
          ? Haptics.NotificationFeedbackType.Success
          : Haptics.NotificationFeedbackType.Error
      );
      if (!Result.ok) {
        Alert.alert('That did not work', Result.detail || 'The server refused the request.');
        return;
      }
      // Closing on success and staying open on failure is deliberate: a refused
      // action leaves the operator where they can read the reason and try the
      // next thing, rather than dumping them back on the list with a toast.
      onClose();
    } catch (Error_) {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert('That did not work', String((Error_ as Error)?.message || Error_));
    } finally {
      SetBusy(null);
    }
  };

  const Press = (action: Action) => {
    if (!action.confirm) {
      void Run(action);
      return;
    }
    // A Critical script reads as destructive, so Cancel is the button that looks
    // like the safe default, as it is in the desk's red confirmation.
    Alert.alert(action.label, action.confirm, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: action.kind.type === 'script' ? 'Run Script' : 'Run',
        style: action.critical ? 'destructive' : 'default',
        onPress: () => void Run(action),
      },
    ]);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      // Android's hardware back should dismiss the sheet, not the screen behind
      // it. Without this it does the latter, which loses the selection.
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Pressable style={Styles.Backdrop} onPress={onClose} accessibilityLabel="Dismiss" />
      <View
        style={[
          Styles.Sheet,
          {
            backgroundColor: T.Sheet,
            borderColor: T.Border,
            paddingBottom: Insets.bottom + Spacing.Medium,
          },
        ]}
      >
        <View style={[Styles.Grabber, { backgroundColor: T.TextFaint }]} />
        <Text style={[Styles.Title, { color: T.TextMuted }]} numberOfLines={1}>
          {title}
        </Text>

        <ScrollView
          style={Styles.List}
          contentContainerStyle={Styles.ListContent}
          showsVerticalScrollIndicator={false}
        >
          {actions.length === 0 ? (
            <Text style={[Styles.Empty, { color: T.TextMuted }]}>
              Nothing can be done with this selection. Scripts, identify and wake are switched off
              for ShowTrak Remote on this server, or the selection holds no real clients.
            </Text>
          ) : (
            <View style={[Styles.Card, { backgroundColor: T.Surface }]}>
              {actions.map((Item, Index) => (
                <Pressable
                  key={Item.key}
                  accessibilityRole="button"
                  accessibilityLabel={Item.label}
                  accessibilityState={{ busy: Busy === Item.key, disabled: Busy !== null }}
                  disabled={Busy !== null}
                  onPress={() => Press(Item)}
                  style={({ pressed }) => [
                    Styles.Item,
                    Index < actions.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: T.Border,
                    },
                    pressed && { backgroundColor: T.SurfacePressed },
                    Busy !== null && Busy !== Item.key && Styles.ItemDimmed,
                  ]}
                >
                  <View style={[Styles.IconDisc, { backgroundColor: Tint(Item.colour, 0.18) }]}>
                    {Busy === Item.key ? (
                      <ActivityIndicator color={Item.colour} size="small" />
                    ) : (
                      <MaterialCommunityIcons
                        name={Item.icon as IconName}
                        size={18}
                        color={Item.colour}
                      />
                    )}
                  </View>
                  <Text style={[Styles.ItemLabel, { color: T.Text }]} numberOfLines={1}>
                    {Item.label}
                  </Text>
                  {Item.critical ? (
                    <MaterialCommunityIcons name="alert-outline" size={18} color={T.Danger} />
                  ) : null}
                </Pressable>
              ))}
            </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const Styles = StyleSheet.create({
  Backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  Sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '75%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.Small,
    paddingHorizontal: Spacing.Large,
    gap: Spacing.Medium,
  },
  Grabber: {
    alignSelf: 'center',
    width: 36,
    height: 5,
    borderRadius: 3,
  },
  Title: {
    fontSize: FontSize.Caption,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  List: {
    flexGrow: 0,
  },
  ListContent: {
    paddingBottom: Spacing.Small,
  },
  Card: {
    borderRadius: Radius.Large,
    overflow: 'hidden',
  },
  Item: {
    minHeight: MinTouchTarget + 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Medium,
    paddingHorizontal: Spacing.Large,
    paddingVertical: Spacing.Small,
  },
  ItemDimmed: {
    opacity: 0.35,
  },
  IconDisc: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ItemLabel: {
    flex: 1,
    fontSize: FontSize.Body,
    fontWeight: '600',
  },
  Empty: {
    fontSize: FontSize.Body,
    lineHeight: 21,
    padding: Spacing.Medium,
  },
});
