// The alert-rule editor's own controls: the trigger picker, the trigger config
// filters, and one action's settings form.
//
// All of them are drawn from the server's catalogs (src/lib/alert-rules.ts), so
// a trigger or action type the server gains appears here with no app change. A
// settings field of a type this app does not know is drawn by the value it
// holds (text, number or switch); a hidden one is carried but never shown.

import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AlertSoundName } from '@showtrak/server-sdk';

import {
  ActionTypeByID,
  ConfigMetrics,
  ConfigSource,
  DEGRADED_SOURCE_OPTIONS,
  GroupTriggers,
  IsAudioActionMissing,
  SelectChoices,
  SettingControlFor,
  SwitchActionType,
  TRIGGER_CONFIG,
  TriggerNames,
  UnknownConfigKeys,
  WithConfigMetrics,
  WithConfigSource,
  WithSetting,
  type AlertAction,
  type AlertActionType,
  type AlertSettingField,
  type AlertTrigger,
  type AudioAsset,
} from '../lib/alert-rules';
import type { AlarmMetric } from '../state/alert-catalog';
import { PlayAlertSound } from '../state/sounds';
import { Button, IconButton, Muted, TextField } from './components';
import { Field, MultiSelect, NumberField, SelectField, SwitchRow } from './form';
import { FontSize, MinTouchTarget, Radius, Spacing, useTheme } from './theme';

// --- Triggers ------------------------------------------------------------------------

/** The rule's triggers as a field; tapping opens the catalog, grouped by category. */
export function TriggerPickerField({
  value,
  catalog,
  onChange,
}: {
  value: string[];
  catalog: AlertTrigger[];
  onChange: (next: string[]) => void;
}) {
  const T = useTheme();
  const Insets = useSafeAreaInsets();
  const [Open, SetOpen] = useState(false);
  const [Search, SetSearch] = useState('');
  const Needle = Search.trim().toLowerCase();
  const Summary = TriggerNames(value, catalog);
  const Groups = GroupTriggers(
    catalog.filter(
      (Trigger) =>
        !Needle ||
        Trigger.Name.toLowerCase().includes(Needle) ||
        Trigger.Category.toLowerCase().includes(Needle)
    )
  );
  const Toggle = (ID: string) =>
    onChange(value.includes(ID) ? value.filter((Entry) => Entry !== ID) : [...value, ID]);

  return (
    <Field label="Triggers" hint="The rule fires on any of these.">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Triggers: ${Summary}`}
        onPress={() => SetOpen(true)}
        style={({ pressed }) => [
          Styles.FieldButton,
          { backgroundColor: T.Input, borderColor: T.Border },
          pressed && { backgroundColor: T.SurfacePressed },
        ]}
      >
        <Text
          style={[Styles.FieldText, { color: value.length ? T.Text : T.TextFaint }]}
          numberOfLines={1}
        >
          {value.length ? Summary : 'Choose triggers'}
        </Text>
        <MaterialCommunityIcons name="chevron-right" size={20} color={T.TextMuted} />
      </Pressable>
      <Modal
        visible={Open}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => SetOpen(false)}
      >
        <View style={[Styles.Sheet, { backgroundColor: T.Background }]}>
          <View style={Styles.SheetHeader}>
            <Text style={[Styles.SheetTitle, { color: T.Text }]} numberOfLines={1}>
              {`Triggers · ${value.length} chosen`}
            </Text>
            <Button label="Done" tone="ghost" small onPress={() => SetOpen(false)} />
          </View>
          <View style={Styles.SearchBox}>
            <TextField
              value={Search}
              onChangeText={SetSearch}
              placeholder="Search triggers"
              autoCapitalize="none"
              autoCorrect={false}
              clearButtonMode="while-editing"
              accessibilityLabel="Search triggers"
            />
          </View>
          <ScrollView
            style={Styles.List}
            contentContainerStyle={[Styles.ListContent, { paddingBottom: Insets.bottom + 24 }]}
            keyboardShouldPersistTaps="handled"
          >
            {Groups.map((Group) => (
              <View key={Group.Category} style={Styles.Section}>
                <Text style={[Styles.SectionTitle, { color: T.TextMuted }]}>{Group.Category}</Text>
                <View style={[Styles.Card, { backgroundColor: T.Surface, borderColor: T.Border }]}>
                  {Group.Triggers.map((Trigger, Index) => {
                    const On = value.includes(Trigger.ID);
                    return (
                      <Pressable
                        key={Trigger.ID}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: On }}
                        accessibilityLabel={Trigger.Name}
                        onPress={() => Toggle(Trigger.ID)}
                        style={({ pressed }) => [
                          Styles.Row,
                          Index < Group.Triggers.length - 1 && {
                            borderBottomWidth: StyleSheet.hairlineWidth,
                            borderBottomColor: T.Border,
                          },
                          pressed && { backgroundColor: T.SurfacePressed },
                        ]}
                      >
                        <MaterialCommunityIcons
                          name={On ? 'checkbox-marked' : 'checkbox-blank-outline'}
                          size={22}
                          color={On ? T.Accent : T.TextMuted}
                        />
                        <View style={Styles.RowText}>
                          <Text style={[Styles.RowLabel, { color: T.Text }]}>{Trigger.Name}</Text>
                          <Text style={[Styles.RowDetail, { color: T.TextMuted }]}>
                            {`When it ${Trigger.Summary}`}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
            {!Groups.length ? <Muted>No trigger matches.</Muted> : null}
          </ScrollView>
        </View>
      </Modal>
    </Field>
  );
}

/**
 * The filters the server reads from TriggerConfig, shown only while the trigger
 * that reads them is chosen. Keys with no control here are listed, and kept.
 */
export function TriggerConfigFields({
  triggers,
  config,
  metrics,
  onChange,
}: {
  triggers: string[];
  config: Record<string, unknown>;
  metrics: AlarmMetric[];
  onChange: (next: Record<string, unknown>) => void;
}) {
  const Chosen = ConfigMetrics(config);
  // A stored metric the catalog no longer lists stays selectable, so it can be removed.
  const MetricOptions = [
    ...metrics.map((Metric) => ({
      value: Metric.Key,
      label: Metric.Section ? `${Metric.Label} (${Metric.Section})` : Metric.Label,
    })),
    ...Chosen.filter((Key) => !metrics.some((Metric) => Metric.Key === Key)).map((Key) => ({
      value: Key,
      label: Key,
    })),
  ];
  const Unknown = UnknownConfigKeys(config);
  return (
    <>
      {triggers.includes(TRIGGER_CONFIG.Source) ? (
        <SelectField
          label="Degraded: whose"
          hint="Which kind of degradation fires the Degraded trigger."
          value={ConfigSource(config)}
          options={DEGRADED_SOURCE_OPTIONS}
          onChange={(Source) => onChange(WithConfigSource(config, Source))}
        />
      ) : null}
      {triggers.includes(TRIGGER_CONFIG.Metrics) ? (
        MetricOptions.length ? (
          <MultiSelect
            label="Metric alarms: which"
            hint={
              Chosen.length
                ? 'Only alarms on these metrics fire the rule.'
                : 'None chosen: an alarm on any metric fires the rule.'
            }
            value={Chosen}
            options={MetricOptions}
            onChange={(Next) => onChange(WithConfigMetrics(config, Next))}
          />
        ) : (
          <Field label="Metric alarms: which">
            <Muted>An alarm on any metric fires the rule.</Muted>
          </Field>
        )
      ) : null}
      {Unknown.length ? <Muted>{`Also kept as saved: ${Unknown.join(', ')}.`}</Muted> : null}
    </>
  );
}

// --- Actions -------------------------------------------------------------------------

/** One action: its type, then its settings drawn from the type's schema. */
export function ActionFields({
  index,
  action,
  types,
  assets,
  onChange,
  onRemove,
}: {
  index: number;
  action: AlertAction;
  types: AlertActionType[];
  assets: AudioAsset[];
  onChange: (next: AlertAction) => void;
  onRemove: () => void;
}) {
  const T = useTheme();
  const Type = ActionTypeByID(types, action.Type);
  const TypeOptions = types.map((Entry) => ({
    value: Entry.ID,
    label: Entry.Name,
    detail: Entry.Description || undefined,
  }));
  // A type the server no longer offers stays selected (and saved) as is.
  if (action.Type && !Type) {
    TypeOptions.unshift({
      value: action.Type,
      label: `${action.Type} (unknown)`,
      detail: undefined,
    });
  }
  const Missing = IsAudioActionMissing(action, assets);
  return (
    <View style={[Styles.Action, { borderColor: T.Border }]}>
      <View style={Styles.ActionHeader}>
        <Text style={[Styles.ActionTitle, { color: T.Text }]} numberOfLines={1}>
          {`${index + 1}. ${Type?.Name || action.Type || 'New action'}`}
        </Text>
        {Missing ? (
          <MaterialCommunityIcons
            name="alert-outline"
            size={20}
            color={T.Warning}
            accessibilityLabel="Audio file missing"
          />
        ) : null}
        <IconButton
          icon="trash-can-outline"
          label="Remove action"
          color={T.Danger}
          onPress={onRemove}
        />
      </View>
      <SelectField
        label="Does"
        hint={Type?.Description || null}
        value={action.Type}
        options={TypeOptions}
        placeholder="Choose an action"
        onChange={(ID) => onChange(SwitchActionType(action, ActionTypeByID(types, ID)))}
      />
      {Type ? (
        Type.Settings.map((Setting) => (
          <SettingInput
            // Keyed by type so a number field's text resets when the type changes.
            key={`${Type.ID}:${Setting.Key}`}
            field={Setting}
            settings={action.Settings}
            assets={assets}
            onChange={(Raw) => onChange(WithSetting(action, Type, Setting.Key, Raw, assets))}
          />
        ))
      ) : action.Type ? (
        <Muted>
          This server does not describe this action type, so its settings are kept as saved.
        </Muted>
      ) : null}
      {Missing ? (
        <Text style={[Styles.Warning, { color: T.Warning }]}>
          The audio file for this action is missing. Choose another, or import it at the desk.
        </Text>
      ) : null}
    </View>
  );
}

function SettingInput({
  field,
  settings,
  assets,
  onChange,
}: {
  field: AlertSettingField;
  settings: Record<string, unknown>;
  assets: AudioAsset[];
  onChange: (raw: unknown) => void;
}) {
  const Value = settings[field.Key];
  const Control = SettingControlFor(field, Value);
  if (Control === 'hidden') return null;
  if (Control === 'switch') {
    return <SwitchRow label={field.Label} value={!!Value} onChange={onChange} />;
  }
  if (Control === 'number') {
    return (
      <NumberField
        label={field.Label}
        value={typeof Value === 'number' ? Value : Value == null ? null : Number(Value)}
        min={field.Min}
        max={field.Max}
        onChange={(Next) => {
          if (Next !== null) onChange(Next);
        }}
      />
    );
  }
  if (Control === 'select') {
    const Choices = SelectChoices(field, Value, assets, settings);
    const Current = Value == null ? '' : String(Value);
    return (
      <View style={Styles.SelectRow}>
        <View style={Styles.SelectGrow}>
          <SelectField
            label={field.Label}
            value={Current}
            options={Choices}
            placeholder={
              field.Source === 'audio-assets' && !Choices.length
                ? 'No audio assets (import some at the desk)'
                : 'Choose…'
            }
            onChange={onChange}
          />
        </View>
        {field.Preview === 'sound' && Current ? (
          <Button
            label="Preview"
            icon="play"
            small
            style={Styles.Preview}
            onPress={() => PlayAlertSound(Current as AlertSoundName)}
          />
        ) : null}
      </View>
    );
  }
  return (
    <Field label={field.Label}>
      <TextField
        value={Value == null ? '' : String(Value)}
        onChangeText={onChange}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={field.Label}
      />
    </Field>
  );
}

const Styles = StyleSheet.create({
  FieldButton: {
    minHeight: MinTouchTarget,
    borderRadius: Radius.Medium,
    borderWidth: 1,
    paddingHorizontal: Spacing.Medium,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
  },
  FieldText: { flex: 1, fontSize: FontSize.Body },
  Sheet: { flex: 1 },
  SheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.Large,
    paddingTop: Spacing.Large,
    paddingBottom: Spacing.Small,
    gap: Spacing.Medium,
  },
  SheetTitle: { flex: 1, fontSize: FontSize.Heading, fontWeight: '700' },
  SearchBox: { paddingHorizontal: Spacing.Large },
  List: { flex: 1 },
  ListContent: { padding: Spacing.Large, gap: Spacing.Large },
  Section: { gap: Spacing.Small },
  SectionTitle: {
    fontSize: FontSize.Caption,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  Card: { borderRadius: Radius.Large, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  Row: {
    minHeight: MinTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Medium,
    paddingHorizontal: Spacing.Medium,
    paddingVertical: Spacing.Small,
  },
  RowText: { flex: 1, gap: 1 },
  RowLabel: { fontSize: FontSize.Body, fontWeight: '600' },
  RowDetail: { fontSize: FontSize.Caption },
  Action: {
    borderWidth: 1,
    borderRadius: Radius.Medium,
    padding: Spacing.Medium,
    gap: Spacing.Medium,
  },
  ActionHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.Small },
  ActionTitle: { flex: 1, fontSize: FontSize.Body, fontWeight: '700' },
  Warning: { fontSize: FontSize.Small },
  SelectRow: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.Small },
  SelectGrow: { flex: 1 },
  Preview: { minHeight: MinTouchTarget },
});
