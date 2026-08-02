// The actions sheet — the phone's version of the desktop's right-click menu.
//
// Built rather than delegated to ActionSheetIOS, for one reason that decides it:
// the desktop's menu gives every script its own icon and colour, and operators
// navigate that menu by colour under pressure. A system action sheet is text
// only, so using one would drop the single feature that makes the menu fast.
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
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import type { Action } from '../lib/selection';
import { Colours, FontSize, MinTouchTarget, Radius, Spacing } from './theme';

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
      // next thing, rather than dumping them back on the grid with a toast.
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
    Alert.alert(action.label, action.confirm, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Run', onPress: () => void Run(action) },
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
      <View style={[Styles.Sheet, { paddingBottom: Insets.bottom + Spacing.Medium }]}>
        <View style={Styles.Grabber} />
        <Text style={Styles.Title}>{title}</Text>

        <ScrollView
          style={Styles.List}
          contentContainerStyle={Styles.ListContent}
          showsVerticalScrollIndicator={false}
        >
          {actions.length === 0 ? (
            <Text style={Styles.Empty}>
              Nothing can be done with this selection. Scripts, identify and wake are switched off
              for ShowTrak Remote on this server, or the selection holds no real clients.
            </Text>
          ) : (
            actions.map((Item) => (
              <Pressable
                key={Item.key}
                accessibilityRole="button"
                accessibilityLabel={Item.label}
                accessibilityState={{ busy: Busy === Item.key, disabled: Busy !== null }}
                disabled={Busy !== null}
                onPress={() => Press(Item)}
                style={({ pressed }) => [
                  Styles.Item,
                  pressed && Styles.ItemPressed,
                  Busy !== null && Busy !== Item.key && Styles.ItemDimmed,
                ]}
              >
                {Busy === Item.key ? (
                  <ActivityIndicator color={Item.colour} style={Styles.Icon} />
                ) : (
                  <Ionicons
                    name={Item.icon as never}
                    size={20}
                    color={Item.colour}
                    style={Styles.Icon}
                  />
                )}
                <Text style={Styles.ItemLabel} numberOfLines={1}>
                  {Item.label}
                </Text>
              </Pressable>
            ))
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const Styles = StyleSheet.create({
  Backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  Sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '75%',
    backgroundColor: '#171334',
    borderTopLeftRadius: Radius.Large,
    borderTopRightRadius: Radius.Large,
    borderTopWidth: 1,
    borderColor: Colours.Border,
    paddingTop: Spacing.Small,
    paddingHorizontal: Spacing.Medium,
    gap: Spacing.Small,
  },
  Grabber: {
    alignSelf: 'center',
    width: 36,
    height: 5,
    borderRadius: 3,
    backgroundColor: Colours.TextFaint,
  },
  Title: {
    color: Colours.TextMuted,
    fontSize: FontSize.Caption,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    paddingHorizontal: Spacing.Small,
  },
  List: {
    flexGrow: 0,
  },
  ListContent: {
    gap: Spacing.Tight,
  },
  Item: {
    minHeight: MinTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Medium,
    paddingHorizontal: Spacing.Small,
    borderRadius: Radius.Medium,
  },
  ItemPressed: {
    backgroundColor: Colours.SurfacePressed,
  },
  ItemDimmed: {
    opacity: 0.35,
  },
  Icon: {
    width: 24,
    textAlign: 'center',
  },
  ItemLabel: {
    flex: 1,
    color: Colours.Text,
    fontSize: FontSize.Body,
    fontWeight: '600',
  },
  Empty: {
    color: Colours.TextMuted,
    fontSize: FontSize.Body,
    lineHeight: 21,
    padding: Spacing.Medium,
  },
});
