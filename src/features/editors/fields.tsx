// The pieces the monitor, dummy and FreeKiosk editors share: a check type's
// settings drawn from the schema the server sends, the grouped check-type
// picker, the group picker, and a read through the management bridge.
//
// The settings form is generic on purpose. A check type declares its fields
// (boolean, number, select, string, list, names, channels) and this draws
// them; nothing here knows what a QLab or a TASCAM is. The rules — which field
// shows when, what a value starts as, what is sent — are in
// src/lib/monitor-fields, where they are tested.

import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AddListItem,
  ChannelChoices,
  FieldOptions,
  FieldVisible,
  GroupMethods,
  NumberedDefault,
  SplitFields,
  ToggleChannel,
  type MethodSchema,
  type SettingField,
  type SettingValue,
  type SettingValues,
} from '../../lib/monitor-fields';
import { useGroups } from '../../state/hooks';
import { Session } from '../../state/session';
import { Button, Muted, TextField } from '../../ui/components';
import { Field, NumberField, SelectField, SwitchRow } from '../../ui/form';
import { FontSize, MinTouchTarget, Radius, Spacing, useTheme } from '../../ui/theme';

/**
 * Read something through the management bridge, or null when it failed. Reads
 * never alert: the screen says what it could not load.
 */
export async function RpcRead<T>(channel: string, args: unknown[] = []): Promise<T | null> {
  const Controller = Session.getController();
  if (!Controller?.rpc) return null;
  try {
    const Result = await Controller.rpc(channel, args);
    return Result.ok ? ((Result.result as T) ?? null) : null;
  } catch {
    return null;
  }
}

/** -1 stands for "No Group" in a picker, whose values cannot be null. */
export const NO_GROUP = -1;

/** The group picker every editor has: No Group, then the workspace's groups. */
export function GroupSelect({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (next: number | null) => void;
}) {
  const Groups = useGroups();
  const Options = useMemo(
    () => [
      { value: NO_GROUP, label: 'No Group' },
      ...Groups.map((Group) => ({
        value: Group.GroupID,
        label: Group.Title || `Group ${Group.GroupID}`,
      })),
    ],
    [Groups]
  );
  return (
    <SelectField
      label="Group"
      value={value ?? NO_GROUP}
      options={Options}
      onChange={(Next) => onChange(Next === NO_GROUP ? null : Next)}
    />
  );
}

// --- The check type picker ---------------------------------------------------------

/**
 * The check type, chosen from a sheet grouped as on the desk (Show Control,
 * Lighting, Sound…). About sixty types is too many for a flat list.
 */
export function MethodPicker({
  methods,
  value,
  onChange,
}: {
  methods: MethodSchema[];
  value: string;
  onChange: (next: string) => void;
}) {
  const T = useTheme();
  const Insets = useSafeAreaInsets();
  const [Open, SetOpen] = useState(false);
  const Current = methods.find((Method) => Method.ID === value);
  const Groups = useMemo(() => GroupMethods(methods), [methods]);
  return (
    <Field label="Check type">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Check type: ${Current?.Name || value || 'Choose'}`}
        onPress={() => SetOpen(true)}
        style={({ pressed }) => [
          Styles.Select,
          { backgroundColor: pressed ? T.SurfacePressed : T.Input, borderColor: T.Border },
        ]}
      >
        <Text style={[Styles.SelectText, { color: T.Text }]} numberOfLines={1}>
          {Current?.Name || value || 'Choose…'}
        </Text>
        <MaterialCommunityIcons name="chevron-down" size={20} color={T.TextMuted} />
      </Pressable>
      <Modal visible={Open} transparent animationType="slide" onRequestClose={() => SetOpen(false)}>
        <Pressable
          style={Styles.Backdrop}
          onPress={() => SetOpen(false)}
          accessibilityLabel="Dismiss"
        />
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
          <ScrollView>
            {Groups.map((Group) => (
              <View key={Group.group} style={Styles.SheetGroup}>
                <Text style={[Styles.SheetHeading, { color: T.TextMuted }]}>{Group.group}</Text>
                <View style={[Styles.SheetCard, { backgroundColor: T.Surface }]}>
                  {Group.methods.map((Method, Index) => {
                    const On = Method.ID === value;
                    return (
                      <Pressable
                        key={Method.ID}
                        accessibilityRole="button"
                        accessibilityState={{ selected: On }}
                        onPress={() => {
                          SetOpen(false);
                          if (!On) onChange(Method.ID);
                        }}
                        style={({ pressed }) => [
                          Styles.SheetRow,
                          Index < Group.methods.length - 1 && {
                            borderBottomWidth: StyleSheet.hairlineWidth,
                            borderBottomColor: T.Border,
                          },
                          pressed && { backgroundColor: T.SurfacePressed },
                        ]}
                      >
                        <View style={Styles.SheetRowText}>
                          <Text style={[Styles.SheetRowLabel, { color: T.Text }]}>
                            {Method.Name}
                          </Text>
                          {Method.Description ? (
                            <Text style={[Styles.Hint, { color: T.TextMuted }]} numberOfLines={2}>
                              {Method.Description}
                            </Text>
                          ) : null}
                        </View>
                        {On ? (
                          <MaterialCommunityIcons name="check" size={20} color={T.Accent} />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </Field>
  );
}

// --- One settings field ------------------------------------------------------------

function LabelOf(field: SettingField): string {
  return `${field.Label || field.Key}${field.Required ? ' *' : ''}`;
}

/** One field of a check type's settings, drawn for its type. */
export function SettingFieldInput({
  field,
  value,
  values,
  onChange,
}: {
  field: SettingField;
  value: SettingValue | undefined;
  /** Every field's value, for a channel grid named from its names field. */
  values: SettingValues;
  onChange: (next: SettingValue) => void;
}) {
  const Label = LabelOf(field);
  const Hint = field.Note || null;
  switch (field.Type) {
    case 'boolean':
      return <SwitchRow label={Label} hint={Hint} value={!!value} onChange={onChange} />;
    case 'number':
      return (
        <NumberField
          label={Label}
          hint={Hint}
          value={typeof value === 'number' ? value : null}
          onChange={onChange}
          min={field.Min}
          max={field.Max}
          allowEmpty
          decimals
        />
      );
    case 'select':
      return (
        <SelectField
          label={Label}
          hint={Hint}
          value={String(value ?? '')}
          options={FieldOptions(field)}
          onChange={onChange}
        />
      );
    case 'list':
      return (
        <ListInput
          field={field}
          label={Label}
          hint={Hint}
          value={Array.isArray(value) ? value : []}
          onChange={onChange}
        />
      );
    case 'names':
      return (
        <NamesInput
          field={field}
          label={Label}
          hint={Hint}
          value={Array.isArray(value) ? value : []}
          onChange={onChange}
        />
      );
    case 'channels':
      return (
        <ChannelsInput
          field={field}
          label={Label}
          hint={Hint}
          value={Array.isArray(value) ? value : []}
          values={values}
          onChange={onChange}
        />
      );
    default:
      // A string, or a type this app predates: a text box is the honest fallback.
      return (
        <Field label={Label} hint={Hint}>
          <TextField
            value={value == null || Array.isArray(value) ? '' : String(value)}
            onChangeText={onChange}
            autoCapitalize="none"
            autoCorrect={false}
            // A device password or passcode is masked, as the desk masks it,
            // and kept out of iOS's password prompt: it is not the operator's.
            secureTextEntry={!!field.Sensitive}
            textContentType={field.Sensitive ? 'oneTimeCode' : undefined}
            autoComplete={field.Sensitive ? 'off' : undefined}
            accessibilityLabel={field.Label || field.Key}
          />
        </Field>
      );
  }
}

/** A list of values as removable chips, with a box to add another. */
function ListInput({
  field,
  label,
  hint,
  value,
  onChange,
}: {
  field: SettingField;
  label: string;
  hint: string | null;
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const T = useTheme();
  const [Typed, SetTyped] = useState('');
  const [Error_, SetError] = useState<string | null>(null);
  const Add = () => {
    const Result = AddListItem(field, value, Typed);
    SetError(Result.error);
    if (!Result.error) {
      onChange(Result.list);
      SetTyped('');
    }
  };
  return (
    <Field label={label} hint={hint}>
      {value.length ? (
        <View style={Styles.Chips}>
          {value.map((Entry) => (
            <Pressable
              key={Entry}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${Entry}`}
              onPress={() => onChange(value.filter((Other) => Other !== Entry))}
              style={[Styles.Chip, { backgroundColor: T.AccentSoft, borderColor: T.Accent }]}
            >
              <Text style={[Styles.ChipText, { color: T.Text }]}>{Entry}</Text>
              <MaterialCommunityIcons name="close" size={14} color={T.TextMuted} />
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={Styles.AddRow}>
        <TextField
          style={Styles.AddInput}
          value={Typed}
          onChangeText={(Next) => {
            SetTyped(Next);
            SetError(null);
          }}
          onSubmitEditing={Add}
          placeholder={`Add ${field.Label || field.Key}…`}
          keyboardType={field.ItemType === 'number' ? 'numbers-and-punctuation' : 'default'}
          autoCapitalize="none"
          autoCorrect={false}
          error={Error_}
          accessibilityLabel={`Add ${field.Label || field.Key}`}
        />
        <Button label="Add" small onPress={Add} disabled={!Typed.trim()} />
      </View>
    </Field>
  );
}

/** One box per channel; a blank box means the numbered default, shown as its placeholder. */
function NamesInput({
  field,
  label,
  hint,
  value,
  onChange,
}: {
  field: SettingField;
  label: string;
  hint: string | null;
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const T = useTheme();
  return (
    <Field label={label} hint={hint}>
      {value.map((Entry, Index) => (
        <View key={Index} style={Styles.NameRow}>
          <Text style={[Styles.NameNumber, { color: T.TextMuted }]}>{Index + 1}</Text>
          <TextField
            style={Styles.AddInput}
            value={Entry}
            maxLength={64}
            placeholder={NumberedDefault(field.ItemDefault, Index + 1)}
            onChangeText={(Next) => onChange(value.map((Old, I) => (I === Index ? Next : Old)))}
            accessibilityLabel={`${field.Label || field.Key} ${Index + 1}`}
          />
        </View>
      ))}
    </Field>
  );
}

/** A tick per channel, grouped, each named from its names field. */
function ChannelsInput({
  field,
  label,
  hint,
  value,
  values,
  onChange,
}: {
  field: SettingField;
  label: string;
  hint: string | null;
  value: string[];
  values: SettingValues;
  onChange: (next: string[]) => void;
}) {
  const T = useTheme();
  const Groups = ChannelChoices(field, values);
  return (
    <Field label={label} hint={hint}>
      {Groups.map((Group) => (
        <View key={Group.label} style={Styles.ChannelGroup}>
          {Groups.length > 1 ? (
            <Text style={[Styles.ChannelHeading, { color: T.TextMuted }]}>{Group.label}</Text>
          ) : null}
          <View style={Styles.Chips}>
            {Group.items.map((Item) => {
              const On = value.includes(Item.id);
              return (
                <Pressable
                  key={Item.id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: On }}
                  accessibilityLabel={Item.name}
                  onPress={() => onChange(ToggleChannel(field, value, Item.id))}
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
                    {Item.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </Field>
  );
}

// --- A check type's whole settings form ---------------------------------------------

/**
 * Every visible field of a check type: the inline ones, then the Advanced ones
 * behind a disclosure, closed until asked for, as on the desk. Hidden fields
 * keep their values; they are still saved.
 */
export function SettingsFields({
  method,
  values,
  onChange,
}: {
  method: MethodSchema | undefined;
  values: SettingValues;
  onChange: (key: string, next: SettingValue) => void;
}) {
  const T = useTheme();
  const [ShowAdvanced, SetShowAdvanced] = useState(false);
  const { basic, advanced } = SplitFields(method);
  const Visible = (Fields: SettingField[]) => Fields.filter((Entry) => FieldVisible(Entry, values));
  const Draw = (Fields: SettingField[]) =>
    Visible(Fields).map((Entry) => (
      <SettingFieldInput
        key={Entry.Key}
        field={Entry}
        value={values[Entry.Key]}
        values={values}
        onChange={(Next) => onChange(Entry.Key, Next)}
      />
    ));
  const AdvancedShown = Visible(advanced);
  return (
    <>
      {Draw(basic)}
      {AdvancedShown.length ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: ShowAdvanced }}
            onPress={() => SetShowAdvanced(!ShowAdvanced)}
            style={Styles.Disclosure}
          >
            <MaterialCommunityIcons
              name={ShowAdvanced ? 'chevron-down' : 'chevron-right'}
              size={20}
              color={T.TextMuted}
            />
            <Text style={[Styles.DisclosureText, { color: T.TextMuted }]}>
              Advanced ({AdvancedShown.length})
            </Text>
          </Pressable>
          {ShowAdvanced ? Draw(advanced) : null}
        </>
      ) : null}
      {!basic.length && !advanced.length ? <Muted>This check type has no settings.</Muted> : null}
    </>
  );
}

const Styles = StyleSheet.create({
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
  Backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.55)' },
  Sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '85%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.Small,
    paddingHorizontal: Spacing.Large,
    gap: Spacing.Medium,
  },
  Grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3 },
  SheetGroup: { gap: Spacing.Small, marginBottom: Spacing.Medium },
  SheetHeading: {
    fontSize: FontSize.Caption,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  SheetCard: { borderRadius: Radius.Large, overflow: 'hidden' },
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
  Hint: { fontSize: FontSize.Caption, lineHeight: 16 },
  Chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.Small },
  Chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: Radius.Pill,
    paddingHorizontal: Spacing.Medium,
    minHeight: 36,
  },
  ChipText: { fontSize: FontSize.Small, fontWeight: '600' },
  AddRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.Small },
  AddInput: { flex: 1 },
  NameRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.Small },
  NameNumber: { width: 22, textAlign: 'right', fontSize: FontSize.Small, fontWeight: '700' },
  ChannelGroup: { gap: 6 },
  ChannelHeading: { fontSize: FontSize.Caption, fontWeight: '700' },
  Disclosure: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: MinTouchTarget,
  },
  DisclosureText: {
    fontSize: FontSize.Caption,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
});
