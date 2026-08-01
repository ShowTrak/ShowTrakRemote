// Shared building blocks.
//
// Everything here assumes a phone held one-handed, in the dark, by someone who
// is mid-task and cannot afford to look twice. That drives three rules the
// components enforce rather than leave to each screen:
//
//   Touch targets never fall below MinTouchTarget, even when the label is short.
//   Every action reports what happened — silence during a show is unacceptable.
//   Destructive and broad actions confirm first; a phone in a pocket is not a
//   mouse on a desk.

import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';

import { Colours, FontSize, MinTouchTarget, Radius, Spacing } from './theme';

export function Screen({ children }: { children: ReactNode }) {
  return <View style={Styles.Screen}>{children}</View>;
}

export function ScrollScreen({ children }: { children: ReactNode }) {
  return (
    <ScrollView
      style={Styles.Screen}
      contentContainerStyle={Styles.ScrollContent}
      keyboardShouldPersistTaps="handled"
      // The iOS header and tab bar are transparent over a system blur, so the
      // scroll view has to inset itself past them. Without this the first row
      // sits under the header and the last under the tab bar — the cost of
      // getting the blur for free.
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustsScrollIndicatorInsets
    >
      {children}
    </ScrollView>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <Text style={Styles.SectionTitle}>{children}</Text>;
}

export function Muted({ children }: { children: ReactNode }) {
  return <Text style={Styles.Muted}>{children}</Text>;
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[Styles.Card, style]}>{children}</View>;
}

export type ButtonTone = 'default' | 'primary' | 'danger';

/**
 * What an action hands back.
 *
 * `void` for navigation and local state; a result for anything that crossed the
 * network, so the button can report what the server actually said.
 */
export type ActionResult = { ok: boolean; detail?: string } | void;

/**
 * A button that reports its own outcome.
 *
 * `onPress` may return a `{ ok, detail }` result; when it does, the button
 * shows a spinner for the duration and fires distinct success/failure haptics.
 * Handing that to every call site would guarantee some of them forget, and a
 * command that silently did nothing is the worst thing this app can do.
 */
export function Button({
  label,
  onPress,
  tone = 'default',
  disabled = false,
  confirm,
  style,
}: {
  label: string;
  onPress: () => ActionResult | Promise<ActionResult>;
  tone?: ButtonTone;
  disabled?: boolean;
  /** Ask first. Use for anything broad, destructive, or mode-changing. */
  confirm?: { title: string; message: string; confirmLabel?: string };
  style?: StyleProp<ViewStyle>;
}) {
  const [Busy, SetBusy] = useState(false);

  const Run = async () => {
    if (Busy || disabled) return;
    SetBusy(true);
    try {
      const Result = await onPress();
      if (Result && typeof Result === 'object' && 'ok' in Result) {
        await Haptics.notificationAsync(
          Result.ok
            ? Haptics.NotificationFeedbackType.Success
            : Haptics.NotificationFeedbackType.Error
        );
        if (!Result.ok) {
          Alert.alert('That did not work', Result.detail || 'The server refused the request.');
        }
      } else {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }
    } catch (Error_) {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert('That did not work', String((Error_ as Error)?.message || Error_));
    } finally {
      SetBusy(false);
    }
  };

  const Press = () => {
    if (!confirm) {
      void Run();
      return;
    }
    Alert.alert(confirm.title, confirm.message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: confirm.confirmLabel || 'Confirm',
        style: tone === 'danger' ? 'destructive' : 'default',
        onPress: () => void Run(),
      },
    ]);
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || Busy, busy: Busy }}
      onPress={Press}
      disabled={disabled || Busy}
      style={({ pressed }) => [
        Styles.Button,
        tone === 'primary' && Styles.ButtonPrimary,
        tone === 'danger' && Styles.ButtonDanger,
        (disabled || Busy) && Styles.ButtonDisabled,
        pressed && Styles.ButtonPressed,
        style,
      ]}
    >
      {Busy ? (
        <ActivityIndicator color={Colours.Text} />
      ) : (
        <Text style={[Styles.ButtonLabel, tone === 'primary' && Styles.ButtonLabelPrimary]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

/** A tappable row. Used wherever a list leads somewhere. */
export function Row({
  title,
  subtitle,
  accessory,
  onPress,
  leading,
}: {
  title: string;
  subtitle?: string;
  accessory?: ReactNode;
  onPress?: () => void;
  leading?: ReactNode;
}) {
  const Body = (
    <View style={Styles.Row}>
      {leading}
      <View style={Styles.RowText}>
        <Text style={Styles.RowTitle} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={Styles.RowSubtitle} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {accessory}
    </View>
  );

  if (!onPress) return Body;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [pressed && Styles.RowPressed]}
    >
      {Body}
    </Pressable>
  );
}

/**
 * The banner that says the data on screen may be out of date.
 *
 * Deliberately loud and impossible to mistake for chrome. A status grid that is
 * confidently, silently wrong is the single most dangerous thing this app could
 * show, so the moment a session drops this has to be the thing the eye lands on.
 */
export function StaleBanner({ message }: { message: string }) {
  return (
    <View style={Styles.StaleBanner}>
      <ActivityIndicator color={Colours.Background} size="small" />
      <Text style={Styles.StaleText}>{message}</Text>
    </View>
  );
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <View style={Styles.Empty}>
      <Text style={Styles.EmptyTitle}>{title}</Text>
      <Text style={Styles.EmptyBody}>{body}</Text>
    </View>
  );
}

const Styles = StyleSheet.create({
  Screen: {
    // Transparent: the shell paints the gradient once, behind everything.
    flex: 1,
  },
  ScrollContent: {
    padding: Spacing.Large,
    gap: Spacing.Medium,
    paddingBottom: Spacing.XLarge * 2,
  },
  SectionTitle: {
    color: Colours.TextMuted,
    fontSize: FontSize.Caption,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginTop: Spacing.Small,
  },
  Muted: {
    color: Colours.TextMuted,
    fontSize: FontSize.Body,
    lineHeight: 21,
  },
  Card: {
    backgroundColor: Colours.Surface,
    borderRadius: Radius.Medium,
    borderWidth: 1,
    borderColor: Colours.Border,
    padding: Spacing.Medium,
    gap: Spacing.Small,
  },
  Button: {
    minHeight: MinTouchTarget,
    borderRadius: Radius.Medium,
    backgroundColor: Colours.SurfaceRaised,
    borderWidth: 1,
    borderColor: Colours.Border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.Large,
  },
  ButtonPrimary: {
    backgroundColor: Colours.Accent,
    borderColor: Colours.Accent,
  },
  ButtonDanger: {
    backgroundColor: Colours.Danger,
    borderColor: Colours.Danger,
  },
  ButtonDisabled: {
    opacity: 0.4,
  },
  ButtonPressed: {
    opacity: 0.7,
  },
  ButtonLabel: {
    color: Colours.Text,
    fontSize: FontSize.Body,
    fontWeight: '600',
    textAlign: 'center',
  },
  ButtonLabelPrimary: {
    color: Colours.AccentText,
  },
  Row: {
    minHeight: MinTouchTarget + 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Medium,
    paddingVertical: Spacing.Small,
  },
  RowPressed: {
    opacity: 0.6,
  },
  RowText: {
    flex: 1,
    gap: 2,
  },
  RowTitle: {
    color: Colours.Text,
    fontSize: FontSize.Body,
    fontWeight: '600',
  },
  RowSubtitle: {
    color: Colours.TextMuted,
    fontSize: FontSize.Caption,
  },
  StaleBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
    backgroundColor: Colours.Edit,
    paddingHorizontal: Spacing.Large,
    paddingVertical: Spacing.Small,
  },
  StaleText: {
    flex: 1,
    color: Colours.Background,
    fontSize: FontSize.Caption,
    fontWeight: '700',
  },
  Empty: {
    padding: Spacing.XLarge,
    gap: Spacing.Small,
    alignItems: 'center',
  },
  EmptyTitle: {
    color: Colours.Text,
    fontSize: FontSize.Title,
    fontWeight: '700',
    textAlign: 'center',
  },
  EmptyBody: {
    color: Colours.TextMuted,
    fontSize: FontSize.Body,
    textAlign: 'center',
    lineHeight: 21,
  },
});
