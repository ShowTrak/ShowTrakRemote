// Form controls for the editors, in the app's card style.
//
// Every editor in the app — a client's details, a group, a monitor and its
// checks, an alert rule — is built from these, so a select, a switch or a
// number reads and behaves the same wherever it appears.

import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLOUR_PALETTE } from '@showtrak/server-sdk';

import { useCapabilities } from '../state/hooks';
import { Act } from '../state/session';
import { Button, Card, Muted, TextField, Toggle } from './components';
import { FontSize, MinTouchTarget, Radius, Spacing, Tint, useTheme } from './theme';

export interface Option<V extends string | number = string> {
  value: V;
  label: string;
  /** A second line under the label in the picker. */
  detail?: string;
}

/** A labelled field wrapper: label above, control below, an optional hint under. */
export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string | null;
  children: ReactNode;
}) {
  const T = useTheme();
  return (
    <View style={Styles.Field}>
      <Text style={[Styles.Label, { color: T.TextMuted }]}>{label}</Text>
      {children}
      {hint ? <Text style={[Styles.Hint, { color: T.TextMuted }]}>{hint}</Text> : null}
    </View>
  );
}

/** A switch with its label and an optional explanation. */
export function SwitchRow({
  label,
  hint,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  hint?: string | null;
  value: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  const T = useTheme();
  return (
    <View style={[Styles.SwitchRow, disabled && { opacity: 0.5 }]}>
      <View style={Styles.SwitchText}>
        <Text style={[Styles.SwitchLabel, { color: T.Text }]}>{label}</Text>
        {hint ? <Text style={[Styles.Hint, { color: T.TextMuted }]}>{hint}</Text> : null}
      </View>
      <Toggle
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: T.Accent, false: T.Track }}
        accessibilityLabel={label}
      />
    </View>
  );
}

/**
 * Pick one of a list. Shows the current choice as a field; tapping it opens a
 * sheet of the options, which suits long lists (scripts, groups, check types)
 * better than a wheel.
 */
export function SelectField<V extends string | number>({
  label,
  hint,
  value,
  options,
  onChange,
  placeholder = 'Choose…',
  disabled = false,
}: {
  label: string;
  hint?: string | null;
  value: V | null | undefined;
  options: readonly Option<V>[];
  onChange: (next: V) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  const T = useTheme();
  const [Open, SetOpen] = useState(false);
  const Current = options.find((Entry) => Entry.value === value);
  return (
    <Field label={label} hint={hint}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${Current?.label || placeholder}`}
        disabled={disabled}
        onPress={() => SetOpen(true)}
        style={({ pressed }) => [
          Styles.Select,
          { backgroundColor: T.Input, borderColor: T.Border },
          pressed && { backgroundColor: T.SurfacePressed },
          disabled && { opacity: 0.5 },
        ]}
      >
        <Text
          style={[Styles.SelectText, { color: Current ? T.Text : T.TextFaint }]}
          numberOfLines={1}
        >
          {Current?.label || placeholder}
        </Text>
        <MaterialCommunityIcons name="chevron-down" size={20} color={T.TextMuted} />
      </Pressable>
      <OptionSheet
        visible={Open}
        title={label}
        options={options}
        selected={value}
        onClose={() => SetOpen(false)}
        onPick={(Next) => {
          SetOpen(false);
          onChange(Next);
        }}
      />
    </Field>
  );
}

/** Pick any number of a list, shown as toggleable chips. */
export function MultiSelect<V extends string | number>({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  label: string;
  hint?: string | null;
  value: readonly V[];
  options: readonly Option<V>[];
  onChange: (next: V[]) => void;
}) {
  const T = useTheme();
  return (
    <Field label={label} hint={hint}>
      <View style={Styles.Chips}>
        {options.map((Entry) => {
          const On = value.includes(Entry.value);
          return (
            <Pressable
              key={String(Entry.value)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: On }}
              accessibilityLabel={Entry.label}
              onPress={() =>
                onChange(On ? value.filter((V) => V !== Entry.value) : [...value, Entry.value])
              }
              style={[
                Styles.Chip,
                {
                  backgroundColor: On ? T.AccentSoft : T.Input,
                  borderColor: On ? T.Accent : T.Border,
                },
              ]}
            >
              {On ? <MaterialCommunityIcons name="check" size={14} color={T.Accent} /> : null}
              <Text style={[Styles.ChipText, { color: On ? T.Text : T.TextMuted }]}>
                {Entry.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Field>
  );
}

/** The sheet SelectField opens. */
export function OptionSheet<V extends string | number>({
  visible,
  title,
  options,
  selected,
  onClose,
  onPick,
}: {
  visible: boolean;
  title: string;
  options: readonly Option<V>[];
  selected?: V | null;
  onClose: () => void;
  onPick: (value: V) => void;
}) {
  const T = useTheme();
  const Insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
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
        <Text style={[Styles.SheetTitle, { color: T.TextMuted }]}>{title}</Text>
        <ScrollView style={Styles.SheetList}>
          <View style={[Styles.SheetCard, { backgroundColor: T.Surface }]}>
            {options.map((Entry, Index) => {
              const On = Entry.value === selected;
              return (
                <Pressable
                  key={String(Entry.value)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: On }}
                  onPress={() => onPick(Entry.value)}
                  style={({ pressed }) => [
                    Styles.SheetRow,
                    Index < options.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: T.Border,
                    },
                    pressed && { backgroundColor: T.SurfacePressed },
                  ]}
                >
                  <View style={Styles.SheetRowText}>
                    <Text style={[Styles.SheetRowLabel, { color: T.Text }]}>{Entry.label}</Text>
                    {Entry.detail ? (
                      <Text style={[Styles.Hint, { color: T.TextMuted }]}>{Entry.detail}</Text>
                    ) : null}
                  </View>
                  {On ? <MaterialCommunityIcons name="check" size={20} color={T.Accent} /> : null}
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

/**
 * A number, typed. Held as text while editing so a half-typed "-" or "1." is
 * not thrown away; reported as a number (or null when empty) on every change.
 */
export function NumberField({
  label,
  hint,
  value,
  onChange,
  unit,
  min,
  max,
  allowEmpty = false,
  decimals = false,
}: {
  label: string;
  hint?: string | null;
  value: number | null | undefined;
  onChange: (next: number | null) => void;
  unit?: string;
  min?: number;
  max?: number;
  allowEmpty?: boolean;
  decimals?: boolean;
}) {
  const T = useTheme();
  const [Text_, SetText] = useState(value == null ? '' : String(value));
  const Parsed = Text_.trim() === '' ? null : Number(Text_);
  const Invalid =
    (Parsed === null && !allowEmpty) ||
    (Parsed !== null &&
      (!Number.isFinite(Parsed) || (min != null && Parsed < min) || (max != null && Parsed > max)));
  return (
    <Field label={label} hint={hint}>
      <View style={Styles.NumberRow}>
        <TextField
          style={Styles.NumberInput}
          value={Text_}
          keyboardType={
            decimals || (min != null && min < 0) ? 'numbers-and-punctuation' : 'number-pad'
          }
          onChangeText={(Next) => {
            SetText(Next);
            const N = Next.trim() === '' ? null : Number(Next);
            if (N === null ? allowEmpty : Number.isFinite(N)) onChange(N);
          }}
          error={
            Invalid
              ? min != null && max != null
                ? `Between ${min} and ${max}.`
                : 'Enter a number.'
              : null
          }
          accessibilityLabel={label}
        />
        {unit ? <Text style={[Styles.Unit, { color: T.TextMuted }]}>{unit}</Text> : null}
      </View>
    </Field>
  );
}

/** The workspace's eight-colour palette, for groups and tags. `null` is no colour. */
export function ColourPicker({
  label,
  value,
  onChange,
  allowNone = true,
}: {
  label: string;
  value: number | null | undefined;
  onChange: (next: number | null) => void;
  allowNone?: boolean;
}) {
  const T = useTheme();
  return (
    <Field label={label}>
      <View style={Styles.Swatches}>
        {allowNone ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="No colour"
            accessibilityState={{ selected: value == null }}
            onPress={() => onChange(null)}
            style={[
              Styles.Swatch,
              { borderColor: value == null ? T.Text : T.Border, backgroundColor: T.Input },
            ]}
          >
            <MaterialCommunityIcons name="cancel" size={18} color={T.TextMuted} />
          </Pressable>
        ) : null}
        {COLOUR_PALETTE.map((Colour, Index) => (
          <Pressable
            key={Colour.hex}
            accessibilityRole="button"
            accessibilityLabel={Colour.name}
            accessibilityState={{ selected: value === Index }}
            onPress={() => onChange(Index)}
            style={[
              Styles.Swatch,
              {
                backgroundColor: Colour.hex,
                borderColor: value === Index ? T.Text : 'transparent',
              },
            ]}
          >
            {value === Index ? (
              <MaterialCommunityIcons name="check" size={18} color="#fff" />
            ) : null}
          </Pressable>
        ))}
      </View>
    </Field>
  );
}

/**
 * Shown where an editor would be, when editing is not possible right now. The
 * two reasons get different treatment, as across the app: a mode block offers
 * the switch (the operator can fix it), a permission block says who can.
 */
export function EditGate({
  allowed,
  editMode,
  what,
  children,
}: {
  /** The capability for this kind of change (clientManagement, …). */
  allowed: boolean;
  editMode: boolean;
  /** "clients", "groups", … for the message. */
  what: string;
  children: ReactNode;
}) {
  if (allowed) return <>{children}</>;
  if (!editMode) {
    return (
      <Card>
        <Muted>{`The server is in Show mode, so ${what} cannot be changed.`}</Muted>
        <Button
          label="Switch to Edit mode"
          icon="pencil-outline"
          confirm={{
            title: 'Switch to Edit mode?',
            message: 'This changes the mode for everyone, including the desk.',
            confirmLabel: 'Switch',
          }}
          onPress={() => Act((Controller) => Controller.enterEditMode())}
        />
      </Card>
    );
  }
  return (
    <Card>
      <Muted>
        {`Changing ${what} is switched off for ShowTrak Remote on this server. It can be enabled under ShowTrak Remote Permissions in its Settings.`}
      </Muted>
    </Card>
  );
}

/** EditGate wired to the session's capabilities for one category. */
export function useEditing(
  category: 'clientManagement' | 'groupManagement' | 'monitoringManagement' | 'alertManagement'
) {
  const Capabilities = useCapabilities();
  return { allowed: Capabilities[category], editMode: Capabilities.editMode };
}

/** Tint helper re-exported for editors that colour a preview. */
export { Tint };

const Styles = StyleSheet.create({
  Field: { gap: 4 },
  Label: {
    fontSize: FontSize.Caption,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  Hint: { fontSize: FontSize.Caption, lineHeight: 16 },
  SwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Medium,
    minHeight: MinTouchTarget,
  },
  SwitchText: { flex: 1, gap: 2 },
  SwitchLabel: { fontSize: FontSize.Body, fontWeight: '600' },
  Select: {
    minHeight: MinTouchTarget,
    borderRadius: Radius.Medium,
    borderWidth: 1,
    paddingHorizontal: Spacing.Medium,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
  },
  SelectText: { flex: 1, fontSize: FontSize.Body },
  Chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.Small },
  Chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: Radius.Pill,
    paddingHorizontal: Spacing.Medium,
    paddingVertical: 6,
  },
  ChipText: { fontSize: FontSize.Small, fontWeight: '600' },
  Backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.55)' },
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
  Grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3 },
  SheetTitle: {
    fontSize: FontSize.Caption,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  SheetList: { flexGrow: 0 },
  SheetCard: { borderRadius: Radius.Large, overflow: 'hidden', marginBottom: Spacing.Small },
  SheetRow: {
    minHeight: MinTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Medium,
    paddingHorizontal: Spacing.Large,
    paddingVertical: Spacing.Small,
  },
  SheetRowText: { flex: 1, gap: 2 },
  SheetRowLabel: { fontSize: FontSize.Body, fontWeight: '600' },
  NumberRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.Small },
  NumberInput: { flex: 1 },
  Unit: { fontSize: FontSize.Body, paddingTop: 14 },
  Swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.Small },
  Swatch: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
