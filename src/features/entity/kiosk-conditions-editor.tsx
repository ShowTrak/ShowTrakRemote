// A FreeKiosk reading tab's section, in Edit mode: the switch that monitors
// the section, and for each reading that can alarm a tick, the condition it
// is expected to meet, and its value or values.
//
// Changes are held here until Save, then sent as one update. The terminal's
// Settings object holds every condition on every tab and the server replaces
// it whole, so the save re-reads the terminal and merges this section's
// changes over what is stored now — a condition changed at the desk on
// another tab meanwhile is kept.

import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type {
  FreeKioskMetricCatalog,
  FreeKioskMetricView,
  FreeKioskTerminalView,
} from '@showtrak/server-sdk';

import { FormatMetricValue, KioskSectionMonitored } from '../../lib/entity-format';
import {
  ConditionDraftOf,
  ConditionShapeOf,
  GroupSettings,
  MergeSettings,
  RowSettings,
  type ConditionDraft,
  type ConditionInput,
} from '../../lib/kiosk-conditions';
import { Change } from '../../state/session';
import { Button, Muted, TextField, Toggle } from '../../ui/components';
import { SelectField } from '../../ui/form';
import { FontSize, Radius, Spacing, useTheme } from '../../ui/theme';
import { RpcRead } from '../editors/fields';

export function KioskSectionEditor({
  terminal,
  catalog,
  section,
  metrics,
  onSaved,
}: {
  terminal: FreeKioskTerminalView;
  catalog: FreeKioskMetricCatalog;
  section: string;
  /** The section's readings that apply in the terminal's display mode. */
  metrics: FreeKioskMetricView[];
  onSaved?: () => void;
}) {
  const T = useTheme();
  const Group = catalog.Groups.find((Entry) => Entry.Key === section);
  const StoredOn = KioskSectionMonitored(terminal, catalog, section);
  const Initial = useMemo(
    () =>
      Object.fromEntries(
        metrics.map((Metric) => [Metric.Key, ConditionDraftOf(catalog, terminal.Settings, Metric)])
      ) as Record<string, ConditionDraft>,
    [catalog, terminal.Settings, metrics]
  );
  const [Drafts, SetDrafts] = useState(Initial);
  const [Monitored, SetMonitored] = useState(StoredOn);
  const [Dirty, SetDirty] = useState(false);
  // What the terminal looked like when a save went out. Until a newer read
  // arrives, the drafts (which are what was saved) stay on screen rather than
  // flicking back to the pre-save copy.
  const SavedOver = useRef<typeof Initial | null>(null);

  // A fresh read from the server replaces the drafts, unless they hold edits.
  useEffect(() => {
    if (Dirty || SavedOver.current === Initial) return;
    SavedOver.current = null;
    SetDrafts(Initial);
    SetMonitored(StoredOn);
  }, [Initial, StoredOn, Dirty]);

  const SetDraft = (Key: string, Changes: Partial<ConditionDraft>) => {
    SetDrafts((Current) => {
      const Base = Current[Key];
      return Base ? { ...Current, [Key]: { ...Base, ...Changes } } : Current;
    });
    SetDirty(true);
  };

  const Save = async () => {
    const Fresh = await RpcRead<FreeKioskTerminalView>('GetFreeKioskTerminal', [terminal.UUID]);
    if (!Fresh) return { ok: false, detail: 'The terminal could not be read before saving.' };
    let Patch: Record<string, unknown> = GroupSettings(catalog, section, Monitored);
    for (const Metric of metrics) {
      const Draft = Drafts[Metric.Key];
      if (Draft && Metric.Operators.length) {
        Patch = { ...Patch, ...RowSettings(catalog, Metric, Draft) };
      }
    }
    const Result = await Change((C) =>
      C.rpc?.('UpdateFreeKioskTerminal', [
        terminal.UUID,
        { Settings: MergeSettings(Fresh.Settings, Patch) },
      ])
    );
    if (Result.ok) {
      SavedOver.current = Initial;
      SetDirty(false);
      onSaved?.();
    }
    return Result;
  };

  return (
    <View style={Styles.Editor}>
      <View style={Styles.SwitchRow}>
        <Text style={[Styles.SwitchLabel, { color: T.Text }]}>
          Monitor {Group?.Label || section}
        </Text>
        <Toggle
          value={Group?.Fixed ? true : Monitored}
          disabled={!!Group?.Fixed}
          onValueChange={(Next) => {
            SetMonitored(Next);
            SetDirty(true);
          }}
          trackColor={{ true: T.Accent, false: T.Track }}
          accessibilityLabel={`Monitor ${Group?.Label || section}`}
        />
      </View>
      {Group?.Fixed ? <Muted>Always monitored.</Muted> : null}

      {metrics.map((Metric) => {
        const Draft = Drafts[Metric.Key];
        const Alarmable = Metric.Operators.length > 0;
        return (
          <View key={Metric.Key} style={[Styles.Reading, { borderTopColor: T.Border }]}>
            <View style={Styles.ReadingRow}>
              {Alarmable && Draft && Monitored ? (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: Draft.on }}
                  accessibilityLabel={`Alarm on ${Metric.Label}`}
                  hitSlop={10}
                  onPress={() => SetDraft(Metric.Key, { on: !Draft.on })}
                >
                  <MaterialCommunityIcons
                    name={Draft.on ? 'checkbox-marked' : 'checkbox-blank-outline'}
                    size={24}
                    color={Draft.on ? T.Accent : T.TextMuted}
                  />
                </Pressable>
              ) : null}
              <Text style={[Styles.ReadingLabel, { color: T.Text }]}>{Metric.Label}</Text>
              <Text style={[Styles.ReadingValue, { color: T.TextMuted }]} numberOfLines={1}>
                {FormatMetricValue(Metric, terminal.Metrics[Metric.Key])}
              </Text>
            </View>
            {Alarmable && Draft && Monitored && Draft.on ? (
              <Condition
                metric={Metric}
                catalog={catalog}
                draft={Draft}
                onChange={(Changes) => SetDraft(Metric.Key, Changes)}
              />
            ) : null}
          </View>
        );
      })}

      <Button
        label="Save"
        icon="content-save-outline"
        tone="primary"
        small
        disabled={!Dirty}
        onPress={Save}
      />
      {Dirty ? (
        <Button
          label="Discard changes"
          tone="ghost"
          small
          onPress={() => {
            SavedOver.current = null;
            SetDirty(false);
          }}
        />
      ) : null}
    </View>
  );
}

/** A ticked reading's condition: the operator, then its value or range. */
function Condition({
  metric,
  catalog,
  draft,
  onChange,
}: {
  metric: FreeKioskMetricView;
  catalog: FreeKioskMetricCatalog;
  draft: ConditionDraft;
  onChange: (changes: Partial<ConditionDraft>) => void;
}) {
  const T = useTheme();
  const Shape = ConditionShapeOf(catalog, metric, draft);
  return (
    <View style={Styles.Condition}>
      {Shape.operators.length ? (
        <SelectField
          label="Expected"
          value={draft.op}
          options={Shape.operators}
          onChange={(op) => onChange({ op })}
        />
      ) : Shape.operatorText ? (
        <Text style={[Styles.Small, { color: T.TextMuted }]}>{Shape.operatorText}</Text>
      ) : null}
      <View style={Styles.Values}>
        {Shape.showInput && Shape.input ? (
          <ValueInput
            input={Shape.input}
            label={Shape.showInput2 ? 'From' : 'Value'}
            onChange={(v) => onChange({ v })}
          />
        ) : null}
        {Shape.showInput2 && Shape.input2 ? (
          <ValueInput input={Shape.input2} label="To" onChange={(v2) => onChange({ v2 })} />
        ) : null}
        {Shape.unit && Shape.showInput ? (
          <Text style={[Styles.Unit, { color: T.TextMuted }]}>{Shape.unit}</Text>
        ) : null}
      </View>
    </View>
  );
}

function ValueInput({
  input,
  label,
  onChange,
}: {
  input: ConditionInput;
  label: string;
  onChange: (value: string) => void;
}) {
  if (input.kind === 'select') {
    return (
      <View style={Styles.Value}>
        <SelectField
          label={label}
          value={input.value}
          options={input.options}
          onChange={onChange}
        />
      </View>
    );
  }
  const Range =
    input.kind === 'number' && input.min != null && input.max != null
      ? `${input.min} to ${input.max}`
      : undefined;
  return (
    <View style={Styles.Value}>
      <TextField
        label={label}
        value={input.value}
        onChangeText={onChange}
        placeholder={Range}
        keyboardType={input.kind === 'number' ? 'numbers-and-punctuation' : 'default'}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={label}
      />
    </View>
  );
}

const Styles = StyleSheet.create({
  Editor: { gap: Spacing.Small },
  SwitchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.Medium },
  SwitchLabel: { flex: 1, fontSize: FontSize.Body, fontWeight: '600' },
  Reading: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.Small, gap: 6 },
  ReadingRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.Small },
  ReadingLabel: { flex: 1, fontSize: FontSize.Small, fontWeight: '600' },
  ReadingValue: { flexShrink: 1, fontSize: FontSize.Small, textAlign: 'right' },
  Condition: {
    gap: Spacing.Small,
    paddingLeft: 32,
    paddingBottom: Spacing.Tight,
    borderRadius: Radius.Small,
  },
  Values: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.Small },
  Value: { flex: 1 },
  Unit: { fontSize: FontSize.Small, paddingBottom: 14 },
  Small: { fontSize: FontSize.Caption },
});
