// Shared building blocks, in the ShowTrak Portal app's visual language (its
// src/ui/components.tsx): translucent rounded cards, uppercase section headings,
// a purple primary button, round icon buttons.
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
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type SwitchProps,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FontSize, MinTouchTarget, Radius, Spacing, Tint, useTheme } from './theme';

export type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

/**
 * Keeps a screen's content clear of system UI at the sides (a landscape notch).
 * Safe areas are not symmetric there, so each side gets its own inset. Goes on
 * the scroll view, not its content, so the background still runs edge to edge.
 */
export function useSafeSides(): { marginLeft: number; marginRight: number } {
  const Insets = useSafeAreaInsets();
  return { marginLeft: Insets.left, marginRight: Insets.right };
}

export function Screen({ children }: { children: ReactNode }) {
  return <View style={Styles.Screen}>{children}</View>;
}

export function ScrollScreen({
  children,
  contentStyle,
  underTabHeader = false,
}: {
  children: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  /**
   * The screen is a tab, under the tab navigator's translucent header. iOS
   * insets a scroll view past a NATIVE stack header by itself, but the tab
   * header is drawn in JavaScript, so the scroll view has to be told its height
   * on both platforms.
   */
  underTabHeader?: boolean;
}) {
  const Insets = useTabHeaderInset(underTabHeader);
  const Sides = useSafeSides();
  return (
    <ScrollView
      style={[Styles.Screen, Sides]}
      contentContainerStyle={[Styles.ScrollContent, Insets.content, contentStyle]}
      keyboardShouldPersistTaps="handled"
      // iOS does not move a scroll view's content above the keyboard on its own;
      // without this a form's Save button sits under it with no way to reach it.
      automaticallyAdjustKeyboardInsets
      // A short form's buttons can sit under the keyboard; a swipe puts it away.
      keyboardDismissMode="on-drag"
      contentInsetAdjustmentBehavior={Insets.behaviour}
      scrollIndicatorInsets={Insets.indicator}
      automaticallyAdjustsScrollIndicatorInsets={false}
    >
      {children}
    </ScrollView>
  );
}

/**
 * How a scroll view clears the header above it: always as padding, on both
 * platforms, with iOS's own automatic insets turned off.
 *
 * iOS could inset past a native stack header by itself, but not alongside
 * `automaticallyAdjustKeyboardInsets`: once the keyboard closes it resets the
 * content inset to zero and the top of the screen stays stuck under the header.
 * Forms need the keyboard handling, so the header is cleared by hand everywhere,
 * as the JavaScript tab header always had to be. A screen with no header clears
 * the status bar instead.
 */
export function useTabHeaderInset(underTabHeader: boolean) {
  const Header = useHeaderHeight();
  const Safe = useSafeAreaInsets();
  const Top = Header || Safe.top;
  return {
    behaviour: 'never' as const,
    content: {
      paddingTop: Top + Spacing.Large,
      // The tab bar already clears the home indicator; a stack screen must.
      ...(underTabHeader ? null : { paddingBottom: Safe.bottom + Spacing.Large }),
    },
    indicator: { top: Top },
  };
}

export function Title({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  const T = useTheme();
  return <Text style={[Styles.Title, { color: T.Text }, style]}>{children}</Text>;
}

/** An uppercase muted heading, with an optional link or button at its right. */
export function SectionTitle({
  children,
  right,
  style,
}: {
  children: ReactNode;
  right?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const T = useTheme();
  return (
    <View style={[Styles.SectionRow, style]}>
      <Text style={[Styles.SectionTitle, { color: T.TextMuted }]} numberOfLines={1}>
        {children}
      </Text>
      {/* A button here keeps its touch area but does not make the heading taller. */}
      {right ? <View style={Styles.SectionRight}>{right}</View> : null}
    </View>
  );
}

/** The accent-coloured text link that sits at the right of a section heading. */
export function SectionLink({ label, onPress }: { label: string; onPress: () => void }) {
  const T = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={10}
      style={({ pressed }) => [Styles.SectionLink, pressed && { opacity: 0.6 }]}
    >
      <Text style={[Styles.SectionLinkText, { color: T.Accent }]}>{label}</Text>
    </Pressable>
  );
}

export function Body({
  children,
  style,
  numberOfLines,
}: {
  children: ReactNode;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  const T = useTheme();
  return (
    <Text style={[Styles.Body, { color: T.Text }, style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  );
}

export function Muted({
  children,
  style,
  numberOfLines,
}: {
  children: ReactNode;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  const T = useTheme();
  return (
    <Text style={[Styles.Muted, { color: T.TextMuted }, style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  );
}

export function Card({
  children,
  style,
  onPress,
  accessibilityLabel,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const T = useTheme();
  const Base = [Styles.Card, { backgroundColor: T.Surface }, style];
  if (!onPress) return <View style={Base}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [...Base, pressed && { backgroundColor: T.SurfacePressed }]}
    >
      {children}
    </Pressable>
  );
}

/**
 * A card whose rows run edge to edge: a list of clients, settings or devices,
 * divided by hairlines. Rows go straight inside.
 */
export function ListCard({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const T = useTheme();
  return <View style={[Styles.ListCard, { backgroundColor: T.Surface }, style]}>{children}</View>;
}

export type ButtonTone = 'default' | 'primary' | 'danger' | 'ghost';

/**
 * What an action hands back.
 *
 * `void` for navigation and local state; a result for anything that crossed the
 * network, so the button can report what the server actually said.
 */
export type ActionResult = { ok: boolean; detail?: string } | void;

/**
 * Run an action and report its outcome: a success or failure haptic, and an
 * alert on failure so nothing fails silently. Shared by every control that
 * talks to the server, so none of them can forget.
 */
export async function RunReported(
  action: () => ActionResult | Promise<ActionResult>
): Promise<void> {
  try {
    const Result = await action();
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
  }
}

/** Ask first, then run. `danger` styles the confirming button as destructive. */
export function Confirm(
  confirm: { title: string; message?: string; confirmLabel?: string },
  run: () => void,
  danger = false
) {
  Alert.alert(confirm.title, confirm.message, [
    { text: 'Cancel', style: 'cancel' },
    {
      text: confirm.confirmLabel || 'Confirm',
      style: danger ? 'destructive' : 'default',
      onPress: run,
    },
  ]);
}

/**
 * A button that reports its own outcome.
 *
 * `onPress` may return a `{ ok, detail }` result; when it does, the button
 * shows a spinner for the duration and fires distinct success/failure haptics.
 */
export function Button({
  label,
  onPress,
  tone = 'default',
  disabled = false,
  confirm,
  style,
  icon,
  small,
}: {
  label: string;
  onPress: () => ActionResult | Promise<ActionResult>;
  tone?: ButtonTone;
  disabled?: boolean;
  /** Ask first. Use for anything broad, destructive, or mode-changing. */
  confirm?: { title: string; message: string; confirmLabel?: string };
  style?: StyleProp<ViewStyle>;
  icon?: IconName;
  small?: boolean;
}) {
  const T = useTheme();
  const [Busy, SetBusy] = useState(false);

  const Run = async () => {
    if (Busy || disabled) return;
    SetBusy(true);
    await RunReported(onPress);
    SetBusy(false);
  };

  const Press = () => {
    if (!confirm) return void Run();
    Confirm(confirm, () => void Run(), tone === 'danger');
  };

  const Background =
    tone === 'primary'
      ? T.Accent
      : tone === 'danger'
        ? T.Danger
        : tone === 'ghost'
          ? 'transparent'
          : T.SurfaceRaised;
  const Foreground =
    tone === 'primary' || tone === 'danger' ? '#ffffff' : tone === 'ghost' ? T.Accent : T.Text;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || Busy, busy: Busy }}
      onPress={Press}
      disabled={disabled || Busy}
      style={({ pressed }) => [
        Styles.Button,
        small && Styles.ButtonSmall,
        {
          backgroundColor: Background,
          borderColor: tone === 'default' ? T.Border : 'transparent',
          opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {Busy ? (
        <ActivityIndicator color={Foreground} />
      ) : (
        <View style={Styles.ButtonInner}>
          {icon ? <MaterialCommunityIcons name={icon} size={18} color={Foreground} /> : null}
          <Text
            style={[
              Styles.ButtonLabel,
              small && { fontSize: FontSize.Small },
              { color: Foreground },
            ]}
            numberOfLines={1}
          >
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

/** A round icon button, as in the Portal's headers and rows. */
export function IconButton({
  icon,
  onPress,
  label,
  color,
  size = 22,
  filled = false,
  style,
}: {
  icon: IconName;
  onPress: () => void;
  label: string;
  color?: string;
  size?: number;
  /** A translucent disc behind the icon, for buttons floating over content. */
  filled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const T = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => [
        Styles.IconButton,
        filled && { backgroundColor: T.Surface, borderColor: T.Border, borderWidth: 1 },
        pressed && { backgroundColor: T.SurfacePressed },
        style,
      ]}
    >
      <MaterialCommunityIcons name={icon} size={size} color={color || T.Text} />
    </Pressable>
  );
}

/**
 * A Switch that sits centred in its row. Use it in place of Switch.
 *
 * React Native's iOS Switch gives itself `alignSelf: 'flex-start'`, which beats
 * the row's `alignItems: 'center'` and pins it to the top of a two-line row.
 */
export function Toggle({ style, ...props }: SwitchProps) {
  return <Switch {...props} style={[Styles.Toggle, style]} />;
}

/** A tinted icon disc for a row's leading edge, as the Portal app's rows carry. */
export function IconDisc({
  name,
  colour,
  size = 34,
}: {
  name: IconName;
  colour: string;
  size?: number;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: Tint(colour, 0.18),
      }}
    >
      <MaterialCommunityIcons name={name} size={Math.round(size * 0.53)} color={colour} />
    </View>
  );
}

/** The round back button the Portal app uses in place of a titled one. */
export function BackButton({ onPress, label }: { onPress: () => void; label: string }) {
  return <IconButton icon="chevron-left" size={26} label={label} onPress={onPress} filled />;
}

export function TextField({
  label,
  style,
  error,
  inputStyle,
  ...props
}: Omit<TextInputProps, 'style'> & {
  label?: string;
  error?: string | null;
  style?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
}) {
  const T = useTheme();
  return (
    <View style={style}>
      {label ? <Text style={[Styles.FieldLabel, { color: T.TextMuted }]}>{label}</Text> : null}
      <TextInput
        placeholderTextColor={T.TextFaint}
        {...props}
        style={[
          Styles.Input,
          { backgroundColor: T.Input, borderColor: error ? T.Danger : T.Border, color: T.Text },
          inputStyle,
        ]}
      />
      {error ? <Text style={[Styles.FieldError, { color: T.Danger }]}>{error}</Text> : null}
    </View>
  );
}

/** A small tinted pill: a mode, a count, a state. */
export function Badge({
  children,
  color,
  style,
  solid = false,
}: {
  children: ReactNode;
  color?: string;
  style?: StyleProp<ViewStyle>;
  /** Filled with the colour rather than tinted by it, for the loudest states. */
  solid?: boolean;
}) {
  const T = useTheme();
  const C = color || T.Accent;
  return (
    <View
      style={[
        Styles.Badge,
        solid
          ? { backgroundColor: C, borderColor: C }
          : { backgroundColor: Tint(C, 0.2), borderColor: Tint(C, 0.4) },
        style,
      ]}
    >
      <Text style={[Styles.BadgeText, { color: solid ? '#ffffff' : C }]}>{children}</Text>
    </View>
  );
}

/**
 * A row in a ListCard: an optional leading element, a title and subtitle, an
 * optional trailing element, and a chevron when it leads somewhere.
 */
export function ListRow({
  title,
  subtitle,
  left,
  right,
  onPress,
  onLongPress,
  chevron = true,
  last = false,
  destructive = false,
  accessibilityLabel,
  accessibilityRole,
  accessibilityState,
  accessibilityActions,
  titleLines = 1,
}: {
  title: string;
  subtitle?: string | null;
  left?: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  chevron?: boolean;
  /** The last row in its card draws no divider under itself. */
  last?: boolean;
  destructive?: boolean;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'checkbox';
  accessibilityState?: { checked?: boolean; disabled?: boolean };
  /**
   * A screen reader reads a pressable row as one control, so a button inside
   * it (a Remove, say) is unreachable. Name it here and it is offered from the
   * row's actions menu instead.
   */
  accessibilityActions?: { label: string; onAction: () => void }[];
  titleLines?: number;
}) {
  const T = useTheme();
  const Inner = (
    <>
      {left ? <View style={Styles.RowLeft}>{left}</View> : null}
      <View style={Styles.RowBody}>
        <Text
          style={[Styles.RowTitle, { color: destructive ? T.Danger : T.Text }]}
          numberOfLines={titleLines}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text style={[Styles.RowSubtitle, { color: T.TextMuted }]} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
      {onPress && chevron ? (
        <MaterialCommunityIcons name="chevron-right" size={22} color={T.TextFaint} />
      ) : null}
    </>
  );
  const RowStyle = [
    Styles.Row,
    !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: T.Border },
  ];
  if (!onPress && !onLongPress) return <View style={RowStyle}>{Inner}</View>;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole={accessibilityRole || 'button'}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      accessibilityActions={accessibilityActions?.map((Action) => ({
        name: Action.label,
        label: Action.label,
      }))}
      onAccessibilityAction={(Event) =>
        accessibilityActions
          ?.find((Action) => Action.label === Event.nativeEvent.actionName)
          ?.onAction()
      }
      style={({ pressed }) => [...RowStyle, pressed && { backgroundColor: T.SurfacePressed }]}
    >
      {Inner}
    </Pressable>
  );
}

/** A two-way switch between peers, such as Show and Edit or IPv4 and IPv6. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  colours,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
  /** A colour per option for its selected state; the accent otherwise. */
  colours?: Partial<Record<T, string>>;
}) {
  const Theme = useTheme();
  return (
    <View style={[Styles.Segmented, { backgroundColor: Theme.Input, borderColor: Theme.Border }]}>
      {options.map((Option) => {
        const On = Option.value === value;
        const Colour = colours?.[Option.value] || Theme.Accent;
        return (
          <Pressable
            key={Option.value}
            accessibilityRole="button"
            accessibilityState={{ selected: On }}
            accessibilityLabel={Option.label}
            onPress={() => onChange(Option.value)}
            style={({ pressed }) => [
              Styles.Segment,
              On && { backgroundColor: Colour },
              pressed && !On && { backgroundColor: Theme.SurfacePressed },
            ]}
          >
            <Text style={[Styles.SegmentLabel, { color: On ? '#ffffff' : Theme.TextMuted }]}>
              {Option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * A big number over a label — the Portal's task counters. Tappable when it
 * leads to the things it counts.
 */
export function StatTile({
  value,
  label,
  color,
  onPress,
}: {
  value: number | string;
  label: string;
  color: string;
  onPress?: () => void;
}) {
  const T = useTheme();
  const Body = (
    <>
      <Text style={[Styles.StatValue, { color }]}>{value}</Text>
      <Text style={[Styles.StatLabel, { color: T.TextMuted }]} numberOfLines={1}>
        {label}
      </Text>
    </>
  );
  if (!onPress) return <View style={[Styles.Stat, { backgroundColor: T.Surface }]}>{Body}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${value} ${label}`}
      onPress={onPress}
      style={({ pressed }) => [
        Styles.Stat,
        { backgroundColor: pressed ? T.SurfacePressed : T.Surface },
      ]}
    >
      {Body}
    </Pressable>
  );
}

/**
 * The banner that says the data on screen may be out of date.
 *
 * Deliberately loud and impossible to mistake for chrome. A status list that is
 * confidently, silently wrong is the single most dangerous thing this app could
 * show, so the moment a session drops this has to be the thing the eye lands on.
 */
export function StaleBanner({ message }: { message: string }) {
  const T = useTheme();
  return (
    <View style={[Styles.StaleBanner, { backgroundColor: T.Mode.EDIT }]}>
      <ActivityIndicator color="#ffffff" size="small" />
      <Text style={Styles.StaleText}>{message}</Text>
    </View>
  );
}

export function EmptyState({
  icon = 'tray',
  title,
  body,
  action,
}: {
  icon?: IconName;
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  const T = useTheme();
  return (
    <View style={Styles.Empty}>
      <MaterialCommunityIcons name={icon} size={40} color={T.TextFaint} />
      <Text style={[Styles.EmptyTitle, { color: T.Text }]}>{title}</Text>
      {body ? (
        <Text style={[Styles.Muted, { color: T.TextMuted, textAlign: 'center' }]}>{body}</Text>
      ) : null}
      {action ? <View style={{ marginTop: Spacing.Medium }}>{action}</View> : null}
    </View>
  );
}

export const Styles = StyleSheet.create({
  Screen: { flex: 1 },
  ScrollContent: {
    padding: Spacing.Large,
    gap: Spacing.Medium,
    paddingBottom: Spacing.XXLarge,
  },
  Title: { fontSize: FontSize.Heading, fontWeight: '700' },
  SectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.Small,
    marginTop: Spacing.Small,
  },
  SectionRight: { marginVertical: -Spacing.Small },
  SectionTitle: {
    flexShrink: 1,
    fontSize: FontSize.Caption,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  SectionLink: { minHeight: 32, justifyContent: 'center' },
  SectionLinkText: { fontSize: FontSize.Body, fontWeight: '600' },
  Body: { fontSize: FontSize.Body, lineHeight: 21 },
  Muted: { fontSize: FontSize.Small, lineHeight: 18 },
  Card: {
    borderRadius: Radius.Large,
    padding: Spacing.Large,
    gap: Spacing.Small,
  },
  ListCard: {
    borderRadius: Radius.Large,
    overflow: 'hidden',
  },
  Button: {
    minHeight: MinTouchTarget,
    borderRadius: Radius.Medium,
    borderWidth: 1,
    paddingHorizontal: Spacing.Large,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ButtonSmall: { minHeight: 36, paddingHorizontal: Spacing.Medium },
  ButtonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
  },
  ButtonLabel: { fontSize: FontSize.Body, fontWeight: '600' },
  IconButton: {
    width: MinTouchTarget - 8,
    height: MinTouchTarget - 8,
    borderRadius: Radius.Pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  FieldLabel: {
    fontSize: FontSize.Caption,
    fontWeight: '600',
    marginBottom: Spacing.Tight,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  FieldError: { fontSize: FontSize.Caption, marginTop: Spacing.Tight },
  Input: {
    minHeight: MinTouchTarget,
    borderRadius: Radius.Medium,
    borderWidth: 1,
    paddingHorizontal: Spacing.Medium,
    paddingVertical: Spacing.Small,
    fontSize: FontSize.Body,
  },
  Badge: {
    borderRadius: Radius.Pill,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
  BadgeText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4 },
  Row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Medium,
    paddingVertical: Spacing.Medium,
    paddingHorizontal: Spacing.Large,
    minHeight: MinTouchTarget + 8,
  },
  RowLeft: { minWidth: 24, alignItems: 'center' },
  Toggle: { alignSelf: 'center' },
  RowBody: { flex: 1, gap: 2 },
  RowTitle: { fontSize: FontSize.Body, fontWeight: '600' },
  RowSubtitle: { fontSize: FontSize.Small },
  Segmented: {
    flexDirection: 'row',
    borderRadius: Radius.Medium,
    borderWidth: 1,
    padding: 3,
    gap: 3,
  },
  Segment: {
    flex: 1,
    minHeight: MinTouchTarget - 10,
    borderRadius: Radius.Medium - 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  SegmentLabel: { fontSize: FontSize.Body, fontWeight: '600' },
  Stat: {
    flex: 1,
    borderRadius: Radius.Large,
    paddingVertical: Spacing.Medium,
    paddingHorizontal: Spacing.Small,
    alignItems: 'center',
    gap: 2,
  },
  StatValue: {
    fontSize: FontSize.Display,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  StatLabel: { fontSize: FontSize.Small },
  StaleBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
    paddingHorizontal: Spacing.Large,
    paddingVertical: Spacing.Small,
  },
  StaleText: {
    flex: 1,
    color: '#ffffff',
    fontSize: FontSize.Caption,
    fontWeight: '700',
  },
  Empty: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.XXLarge,
    gap: Spacing.Small,
  },
  EmptyTitle: {
    fontSize: FontSize.Title,
    fontWeight: '600',
    textAlign: 'center',
  },
});
