// Changing a real client from its screen: what the desk's view modal offers in
// Edit mode, in the app's card style.
//
// Info edits the client's name, slug, group, launch script and disconnect
// grace; Variables its per-client values; Wake on LAN its MAC list; and every
// hardware card gains the desk's Monitor toggle and a conditions table whose
// ticks and limits save the moment they change, as the desk's do. An Actions
// area at the foot of Info unadopts the client or hands its slot to a device
// waiting for adoption.
//
// The rules (what is valid, what travels, what a first tick fills in) live in
// src/lib/client-edit and src/lib/client-conditions, where they are tested
// against the desk's and the server's. This file is only the controls.
//
// Every change goes through Change(), so a refusal (Show mode, a permission
// switched off at the desk, the handler's own error) comes back in words and
// RunReported puts it in front of the operator. Nothing fails silently.

import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type {
  ClientDetail,
  ClientVariableView,
  ClientView,
  GroupView,
  ScriptView,
} from '@showtrak/server-sdk';

import {
  ClampLevel,
  IsTicked,
  ToggleField,
  type ConditionCall,
  type ConditionFields,
  type ConditionResult,
} from '../../lib/client-conditions';
import {
  BuildClientUpdate,
  BuildVariablesUpdate,
  DraftFromRecord,
  GraceOptions,
  MacsFromClient,
  NormaliseMac,
  ValidateDraft,
  type ClientDraft,
  type ClientRecord,
} from '../../lib/client-edit';
import { usePendingAdoption } from '../../state/hooks';
import { Change, Session } from '../../state/session';
import {
  Button,
  Card,
  Confirm,
  Muted,
  RunReported,
  SectionLink,
  TextField,
} from '../../ui/components';
import { EditGate, Field, OptionSheet, SelectField, useEditing } from '../../ui/form';
import { FontSize, MinTouchTarget, Radius, Spacing, useTheme } from '../../ui/theme';
import { Conditions, SectionTitle, type ConditionRow } from './parts';

type Outcome = { ok: boolean; detail: string; data?: unknown };

// --- Calls -------------------------------------------------------------------

/** Send one client-scoped call: the client's UUID, then the call's own arguments. */
export function SendClientCall(uuid: string, call: ConditionCall): Promise<Outcome> {
  return Change((Controller) => Controller.rpc?.(call.channel, [uuid, ...call.args]));
}

/** As SendClientCall, for a request that may already have failed its own checks. */
export function SendClientResult(uuid: string, result: ConditionResult): Promise<Outcome> {
  if ('error' in result) return Promise.resolve({ ok: false, detail: result.error });
  return SendClientCall(uuid, result.call);
}

/** Whether this session can change clients right now (Edit mode and permission). */
export function useClientEditing(): boolean {
  return useEditing('clientManagement').allowed;
}

// --- Monitor toggle and conditions ---------------------------------------------

/**
 * Start or stop watching one item. Stopping asks first: it throws away the
 * conditions set on it, which is not undone by ticking Monitor again.
 */
export function MonitorToggle({
  monitored,
  what,
  onToggle,
}: {
  monitored: boolean;
  /** "this USB device", "CPU usage", … for the confirmation. */
  what: string;
  onToggle: (next: boolean) => Promise<Outcome>;
}) {
  return (
    <Button
      small
      label={monitored ? 'Stop monitoring' : 'Monitor'}
      icon={monitored ? 'eye-off-outline' : 'eye-outline'}
      tone={monitored ? 'ghost' : 'default'}
      style={Styles.Monitor}
      confirm={
        monitored
          ? {
              title: 'Stop monitoring?',
              message: `ShowTrak will stop watching ${what}, and the conditions set on it are cleared.`,
              confirmLabel: 'Stop monitoring',
            }
          : undefined
      }
      onPress={() => onToggle(!monitored)}
    />
  );
}

/** How a condition's value is typed, when it has one. */
export type ConditionInput =
  | { kind: 'number'; unit?: string; fallback: string }
  | { kind: 'address'; fallback: string }
  /** An IP range: the fields are RangeStart and RangeEnd. */
  | { kind: 'range'; fallback: [string, string] }
  | { kind: 'select'; options: readonly { value: string; label: string }[]; fallback: string };

/** A conditions row that can be ticked and, when it has a value, typed into. */
export interface EditableRow extends ConditionRow {
  /** The form field this row ticks. Absent, the row is shown and not editable. */
  field?: string;
  /** Always on (monitoring an item is requiring it to be present). Never sent. */
  locked?: boolean;
  /** Always applies, so it has no tick, only a value (a sustain time). */
  tickless?: boolean;
  input?: ConditionInput;
}

/**
 * The conditions table of a monitored item, editable: a tick per condition, a
 * value where the condition has one. Each change is committed at once — a tick
 * as it is tapped, a typed value when the keyboard is dismissed — and the next
 * push from the server redraws the table from what was actually stored.
 */
export function EditableConditions({
  rows,
  fields,
  onCommit,
}: {
  rows: EditableRow[];
  fields: ConditionFields;
  onCommit: (next: ConditionFields) => Promise<Outcome>;
}) {
  const T = useTheme();
  const [Busy, SetBusy] = useState(false);
  if (!rows.length) return null;

  const Commit = (Next: ConditionFields) => {
    if (Busy) return;
    SetBusy(true);
    void RunReported(() => onCommit(Next)).finally(() => SetBusy(false));
  };

  return (
    <View style={[Styles.Conditions, { borderTopColor: T.Border }]}>
      {rows.map((Row) => {
        const Editable = !!Row.field && !Row.locked && !Row.unsupported;
        const Field_ = Row.field || '';
        const Ticked = Row.locked
          ? true
          : !Editable
            ? !!Row.active
            : Row.tickless
              ? true
              : Row.input?.kind === 'range'
                ? IsTicked(fields, 'RangeStart')
                : IsTicked(fields, Field_);
        const Colour = Row.failing ? T.Status.DEGRADED : Ticked ? T.Text : T.TextMuted;
        const Toggle = () => {
          const Input = Row.input;
          if (Input?.kind === 'range') {
            Commit(
              Ticked
                ? { ...fields, RangeStart: '', RangeEnd: '' }
                : { ...fields, RangeStart: Input.fallback[0], RangeEnd: Input.fallback[1] }
            );
            return;
          }
          Commit(ToggleField(fields, Field_, Input ? Input.fallback : true));
        };
        const Icon = (
          <MaterialCommunityIcons
            name={Ticked ? 'checkbox-marked-circle-outline' : 'checkbox-blank-circle-outline'}
            size={20}
            color={Row.failing ? T.Status.DEGRADED : Ticked ? T.Accent : T.TextFaint}
          />
        );
        return (
          <View key={`${Row.label}:${Field_}`} style={Styles.ConditionBlock}>
            <View style={Styles.Condition}>
              {Editable && !Row.tickless ? (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: Ticked, disabled: Busy }}
                  accessibilityLabel={`Monitor ${Row.label.charAt(0).toLowerCase()}${Row.label.slice(1)}`}
                  onPress={Toggle}
                  disabled={Busy}
                  hitSlop={12}
                  style={({ pressed }) => [Styles.Tick, pressed && { opacity: 0.5 }]}
                >
                  {Icon}
                </Pressable>
              ) : (
                <View style={[Styles.Tick, Row.locked && { opacity: 0.6 }]}>{Icon}</View>
              )}
              <Text style={[Styles.ConditionLabel, { color: Colour }]} numberOfLines={2}>
                {Row.label}
              </Text>
              {Editable && Ticked && Row.input && Row.input.kind !== 'select' ? null : (
                <Text style={[Styles.ConditionValue, { color: Colour }]} numberOfLines={2}>
                  {Row.unsupported ? 'Unsupported' : Row.value}
                </Text>
              )}
            </View>
            {Editable && Ticked && Row.input ? (
              <ConditionValue
                input={Row.input}
                field={Field_}
                fields={fields}
                busy={Busy}
                label={Row.label}
                onCommit={Commit}
              />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

/**
 * A hardware card's conditions: read-only as the desk set them, or editable
 * when this session may change clients. One set of rows serves both, so the
 * two can never disagree about what a condition is called or shows.
 */
export function CardConditions({
  editing,
  rows,
  fields,
  onCommit,
}: {
  editing: boolean;
  rows: EditableRow[];
  fields: ConditionFields;
  onCommit: (next: ConditionFields) => Promise<Outcome>;
}) {
  if (!editing) return <Conditions rows={rows} />;
  return <EditableConditions rows={rows} fields={fields} onCommit={onCommit} />;
}

function ConditionValue({
  input,
  field,
  fields,
  busy,
  label,
  onCommit,
}: {
  input: ConditionInput;
  field: string;
  fields: ConditionFields;
  busy: boolean;
  label: string;
  onCommit: (next: ConditionFields) => void;
}) {
  const T = useTheme();
  if (input.kind === 'select') {
    return (
      <View style={Styles.Choices}>
        {input.options.map((Option) => {
          const On = fields[field] === Option.value;
          return (
            <Pressable
              key={Option.value}
              accessibilityRole="button"
              accessibilityState={{ selected: On, disabled: busy }}
              accessibilityLabel={`${label}: ${Option.label}`}
              disabled={busy}
              onPress={() => !On && onCommit({ ...fields, [field]: Option.value })}
              style={[
                Styles.Choice,
                {
                  backgroundColor: On ? T.AccentSoft : T.Input,
                  borderColor: On ? T.Accent : T.Border,
                },
              ]}
            >
              <Text style={[Styles.ChoiceText, { color: On ? T.Text : T.TextMuted }]}>
                {Option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    );
  }
  if (input.kind === 'range') {
    return (
      <View style={Styles.ValueRow}>
        <CommitInput
          value={String(fields.RangeStart ?? '')}
          label={`${label} start`}
          keyboard="numbers-and-punctuation"
          busy={busy}
          onCommit={(Text_) => onCommit({ ...fields, RangeStart: Text_ })}
        />
        <Text style={{ color: T.TextMuted }}>–</Text>
        <CommitInput
          value={String(fields.RangeEnd ?? '')}
          label={`${label} end`}
          keyboard="numbers-and-punctuation"
          busy={busy}
          onCommit={(Text_) => onCommit({ ...fields, RangeEnd: Text_ })}
        />
      </View>
    );
  }
  return (
    <View style={Styles.ValueRow}>
      <CommitInput
        value={String(fields[field] ?? '')}
        label={label}
        keyboard={input.kind === 'number' ? 'number-pad' : 'numbers-and-punctuation'}
        busy={busy}
        onCommit={(Text_) => onCommit({ ...fields, [field]: Text_ })}
      />
      {input.kind === 'number' && input.unit ? (
        <Text style={[Styles.Unit, { color: T.TextMuted }]}>{input.unit}</Text>
      ) : null}
    </View>
  );
}

/**
 * A typed value that is committed when editing ends, not on every keystroke:
 * "8" on the way to "85" must not be saved as a limit. Follows the stored
 * value when it changes underneath (a save, or an edit at the desk).
 */
function CommitInput({
  value,
  label,
  keyboard,
  busy,
  onCommit,
}: {
  value: string;
  label: string;
  keyboard: 'number-pad' | 'numbers-and-punctuation';
  busy: boolean;
  onCommit: (text: string) => void;
}) {
  const T = useTheme();
  const [Text_, SetText] = useState(value);
  useEffect(() => SetText(value), [value]);
  const Done = () => {
    if (Text_.trim() !== value.trim()) onCommit(Text_.trim());
  };
  return (
    <TextInput
      value={Text_}
      onChangeText={SetText}
      onEndEditing={Done}
      onSubmitEditing={Done}
      editable={!busy}
      keyboardType={keyboard}
      returnKeyType="done"
      autoCapitalize="none"
      autoCorrect={false}
      accessibilityLabel={label}
      placeholderTextColor={T.TextFaint}
      style={[
        Styles.ValueInput,
        { backgroundColor: T.Input, borderColor: T.Border, color: T.Text },
      ]}
    />
  );
}

// --- Audio level ---------------------------------------------------------------

/**
 * Set a live endpoint's level and mute, as the desk's card does. A script-class
 * action: it works in Show mode, and the server may refuse it under this
 * device's permissions, which RunReported reports.
 *
 * The slider sends once, on release — one request per gesture, not one per
 * pixel — and shows the dragged level until the next report replaces it.
 */
export function AudioLevelControl({
  uuid,
  endpointId,
  volume,
  muted,
  canVolume,
  canMute,
}: {
  uuid: string;
  endpointId: string;
  volume: number | null | undefined;
  muted: boolean | null | undefined;
  canVolume: boolean;
  canMute: boolean;
}) {
  const T = useTheme();
  const [Dragging, SetDragging] = useState<number | null>(null);
  const [Width, SetWidth] = useState(1);
  const [Busy, SetBusy] = useState(false);
  const Level = Dragging ?? (typeof volume === 'number' ? volume : 0);

  const Send = (Request: { Volume: number } | { Muted: boolean }) => {
    SetBusy(true);
    void RunReported(() =>
      Change((Controller) =>
        Controller.rpc?.('SetClientAudioLevel', [uuid, { EndpointID: endpointId, ...Request }])
      )
    ).finally(() => {
      SetBusy(false);
      SetDragging(null);
    });
  };
  const At = (X: number) => ClampLevel((X / Math.max(1, Width)) * 100) ?? 0;

  return (
    <View style={Styles.Level}>
      {canMute && muted != null ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={muted ? 'Unmute' : 'Mute'}
          disabled={Busy}
          onPress={() => Send({ Muted: !muted })}
          hitSlop={8}
          style={({ pressed }) => [
            Styles.MuteButton,
            {
              borderColor: muted ? T.Status.DEGRADED : T.Border,
              backgroundColor: pressed ? T.SurfacePressed : T.Input,
            },
          ]}
        >
          <MaterialCommunityIcons
            name={muted ? 'volume-off' : 'volume-high'}
            size={18}
            color={muted ? T.Status.DEGRADED : T.Text}
          />
        </Pressable>
      ) : null}
      {canVolume && volume != null ? (
        <>
          <View
            style={Styles.SliderArea}
            onLayout={(Event) => SetWidth(Event.nativeEvent.layout.width)}
            onStartShouldSetResponder={() => !Busy}
            onMoveShouldSetResponder={() => !Busy}
            onResponderTerminationRequest={() => false}
            onResponderGrant={(Event) => SetDragging(At(Event.nativeEvent.locationX))}
            onResponderMove={(Event) => SetDragging(At(Event.nativeEvent.locationX))}
            onResponderRelease={(Event) => Send({ Volume: At(Event.nativeEvent.locationX) })}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel="Level"
            accessibilityValue={{ min: 0, max: 100, now: Level, text: `${Level}%` }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={(Event) =>
              Send({
                Volume: ClampLevel(
                  Level + (Event.nativeEvent.actionName === 'increment' ? 5 : -5)
                )!,
              })
            }
          >
            <View style={[Styles.SliderTrack, { backgroundColor: T.Track }]}>
              <View
                style={[
                  Styles.SliderFill,
                  { width: `${Level}%`, backgroundColor: muted ? T.TextFaint : T.Accent },
                ]}
              />
            </View>
            <View
              pointerEvents="none"
              style={[
                Styles.SliderThumb,
                { left: `${Level}%`, backgroundColor: T.Text, borderColor: T.Surface },
              ]}
            />
          </View>
          <Text style={[Styles.LevelText, { color: T.TextMuted }]}>{`${Level}%`}</Text>
        </>
      ) : null}
    </View>
  );
}

// --- Info ----------------------------------------------------------------------

const NO_GROUP = -1;
const NO_SCRIPT = '';
const DEFAULT_GRACE = -1;

/**
 * The Info tab's editor. Starts from the full record the tab already read
 * (GetClient), and re-reads it just before saving so only what the operator
 * changed is sent — never a stale copy of a field someone changed at the desk.
 */
export function InfoEditor({
  client,
  detail,
  groups,
  scripts,
  onDone,
}: {
  client: ClientView;
  detail: ClientDetail;
  groups: GroupView[];
  scripts: ScriptView[];
  onDone: (saved: boolean) => void;
}) {
  const Integrated = !!client.Integrated;
  const [Baseline] = useState<ClientRecord>(() => RecordOf(detail, client));
  const [Draft, SetDraft] = useState<ClientDraft>(() => DraftFromRecord(Baseline));
  const Errors = ValidateDraft(Draft, Integrated);
  const Invalid = Object.keys(Errors).length > 0;
  const Set = <K extends keyof ClientDraft>(Key: K, Value: ClientDraft[K]) =>
    SetDraft((Current) => ({ ...Current, [Key]: Value }));

  const Save = async (): Promise<Outcome> => {
    const Fresh = await Change<ClientDetail | null>((Controller) =>
      Controller.rpc?.('GetClient', [client.UUID])
    );
    if (!Fresh.ok) return Fresh;
    const Current = Fresh.data ? RecordOf(Fresh.data, client) : Baseline;
    const Payload = BuildClientUpdate(Draft, Baseline, Current);
    if (!Payload) {
      onDone(false);
      return { ok: true, detail: 'Nothing changed' };
    }
    const Result = await Change((Controller) =>
      Controller.rpc?.('UpdateClient', [client.UUID, Payload])
    );
    if (Result.ok) {
      onDone(true);
      // A new slug is a new address for this screen: follow it, or the next
      // push leaves the screen saying the client no longer exists.
      if (typeof Payload.Slug === 'string') {
        router.setParams({ slug: Payload.Slug });
      }
    }
    return Result;
  };

  const ScriptKnown =
    !Draft.RunOnLaunchScriptID || scripts.some((S) => S.ID === Draft.RunOnLaunchScriptID);
  return (
    <Card style={Styles.Form}>
      <TextFieldRow
        label="Nickname"
        value={Draft.Nickname}
        placeholder={client.Hostname || ''}
        error={Errors.Nickname}
        onChange={(Next) => Set('Nickname', Next)}
      />
      <TextFieldRow
        label="Slug (API / OSC address)"
        value={Draft.Slug}
        error={Errors.Slug}
        onChange={(Next) => Set('Slug', Next)}
      />
      <SelectField
        label="Group"
        value={Draft.GroupID ?? NO_GROUP}
        options={[
          { value: NO_GROUP, label: 'No Group' },
          ...groups.map((Group) => ({
            value: Group.GroupID,
            label: Group.Title || 'Untitled group',
          })),
        ]}
        onChange={(Next) => Set('GroupID', Next === NO_GROUP ? null : Next)}
      />
      {Integrated ? null : (
        <SelectField
          label="Run on Launch"
          hint={Errors.RunOnLaunchScriptID}
          value={Draft.RunOnLaunchScriptID ?? NO_SCRIPT}
          options={[
            { value: NO_SCRIPT, label: 'None' },
            ...scripts.map((Script) => ({ value: Script.ID, label: Script.Name })),
            ...(ScriptKnown
              ? []
              : [{ value: Draft.RunOnLaunchScriptID!, label: 'Unknown script' }]),
          ]}
          onChange={(Next) => Set('RunOnLaunchScriptID', Next || null)}
        />
      )}
      {!Integrated && Draft.RunOnLaunchScriptID ? (
        <Field
          label="Launch Delay"
          hint={
            Errors.RunOnLaunchDelaySeconds ||
            'The client counts down before running it, so the launch can be cancelled.'
          }
        >
          <View style={Styles.ValueRow}>
            <TextField
              style={Styles.Grow}
              value={Draft.RunOnLaunchDelaySeconds}
              keyboardType="number-pad"
              accessibilityLabel="Launch delay in seconds"
              error={Errors.RunOnLaunchDelaySeconds ? ' ' : null}
              onChangeText={(Next) => Set('RunOnLaunchDelaySeconds', Next)}
            />
            <Muted>seconds</Muted>
          </View>
        </Field>
      ) : null}
      <SelectField
        label="Disconnect Grace Period"
        hint="How long the client may be silent before it reads as offline."
        value={Draft.OfflineGraceSeconds ?? DEFAULT_GRACE}
        options={GraceOptions()}
        onChange={(Next) => Set('OfflineGraceSeconds', Next === DEFAULT_GRACE ? null : Next)}
      />
      <View style={Styles.FormButtons}>
        <Button label="Cancel" tone="ghost" style={Styles.Grow} onPress={() => onDone(false)} />
        <Button
          label="Save"
          tone="primary"
          icon="content-save-outline"
          style={Styles.Grow}
          disabled={Invalid}
          onPress={Save}
        />
      </View>
    </Card>
  );
}

function RecordOf(detail: ClientDetail, client: ClientView): ClientRecord {
  return {
    Nickname: detail.Nickname ?? client.Nickname,
    Hostname: detail.Hostname ?? client.Hostname,
    Slug: detail.Slug ?? client.Slug,
    GroupID: detail.GroupID ?? null,
    RunOnLaunchScriptID: detail.RunOnLaunchScriptID ?? null,
    RunOnLaunchDelaySeconds: detail.RunOnLaunchDelaySeconds ?? null,
    OfflineGraceSeconds: detail.OfflineGraceSeconds ?? null,
    Integrated: !!(detail.Integrated ?? client.Integrated),
  };
}

function TextFieldRow({
  label,
  value,
  placeholder,
  error,
  onChange,
}: {
  label: string;
  value: string;
  placeholder?: string;
  error?: string;
  onChange: (next: string) => void;
}) {
  return (
    <Field label={label}>
      <TextField
        value={value}
        placeholder={placeholder}
        error={error}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={label}
        onChangeText={onChange}
      />
    </Field>
  );
}

/** The Edit link over the Info list, or the gate saying why it cannot be edited. */
export function InfoEditLink({ onPress }: { onPress: () => void }) {
  return (
    <SectionTitle right={<SectionLink label="Edit" onPress={onPress} />}>Details</SectionTitle>
  );
}

// --- Variables -----------------------------------------------------------------

/**
 * Per-client values for the show's variables. An empty field inherits the
 * variable's default (null on the wire); only rows that changed are sent.
 */
export function VariablesEditor({
  uuid,
  variables,
  onDone,
}: {
  uuid: string;
  variables: ClientVariableView[];
  onDone: (saved: boolean) => void;
}) {
  const [Typed, SetTyped] = useState<Record<string, string>>(() =>
    Object.fromEntries(variables.map((Row) => [String(Row.VariableID), Row.Value ?? '']))
  );
  const Save = async (): Promise<Outcome> => {
    const Variables = BuildVariablesUpdate(variables, Typed);
    if (!Variables) {
      onDone(false);
      return { ok: true, detail: 'Nothing changed' };
    }
    const Result = await Change((Controller) =>
      Controller.rpc?.('UpdateClient', [uuid, { Variables }])
    );
    if (Result.ok) onDone(true);
    return Result;
  };
  return (
    <Card style={Styles.Form}>
      {variables.map((Variable) => {
        const Key = String(Variable.VariableID);
        return (
          <Field
            key={Key}
            label={Variable.EnvironmentKey || Variable.Key}
            hint={
              [
                Variable.Description,
                Variable.DefaultValue
                  ? `Empty uses the default: ${Variable.DefaultValue}`
                  : 'Empty uses the default (not set).',
              ]
                .filter(Boolean)
                .join(' ') || null
            }
          >
            <TextField
              value={Typed[Key] ?? ''}
              placeholder={Variable.DefaultValue || 'Default'}
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel={Variable.EnvironmentKey || Variable.Key}
              onChangeText={(Next) => SetTyped((Current) => ({ ...Current, [Key]: Next }))}
            />
          </Field>
        );
      })}
      <View style={Styles.FormButtons}>
        <Button label="Cancel" tone="ghost" style={Styles.Grow} onPress={() => onDone(false)} />
        <Button
          label="Save"
          tone="primary"
          icon="content-save-outline"
          style={Styles.Grow}
          onPress={Save}
        />
      </View>
    </Card>
  );
}

// --- Wake on LAN ---------------------------------------------------------------

/** Remove one MAC from the list, after asking. */
export function RemoveMacButton({ uuid, mac }: { uuid: string; mac: string }) {
  const T = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Remove ${mac}`}
      hitSlop={10}
      onPress={() =>
        Confirm(
          {
            title: 'Remove this MAC address?',
            message: `${mac} will no longer be woken. A MAC the client still reports comes back with its next network report.`,
            confirmLabel: 'Remove',
          },
          () =>
            void RunReported(() =>
              Change((Controller) => Controller.rpc?.('RemoveClientMacAddress', [uuid, mac]))
            ),
          true
        )
      }
      style={({ pressed }) => [Styles.IconTap, pressed && { opacity: 0.5 }]}
    >
      <MaterialCommunityIcons name="trash-can-outline" size={20} color={T.Danger} />
    </Pressable>
  );
}

/** Add a MAC by hand, or every address the client reports that is not listed yet. */
export function MacAdder({ client }: { client: ClientView }) {
  const [Typed, SetTyped] = useState('');
  const Mac = NormaliseMac(Typed);
  const Candidates = MacsFromClient(client as ClientDetail);
  const Uuid = client.UUID;

  const AddOne = (Address: string) =>
    Change((Controller) => Controller.rpc?.('AddClientMacAddress', [Uuid, Address]));

  return (
    <>
      <SectionTitle>Add a MAC address</SectionTitle>
      <Card style={Styles.Form}>
        <View style={Styles.ValueRow}>
          <TextField
            style={Styles.Grow}
            value={Typed}
            placeholder="AA:BB:CC:DD:EE:FF"
            autoCapitalize="characters"
            autoCorrect={false}
            accessibilityLabel="MAC address"
            error={Typed.trim() && !Mac ? 'Six pairs of hex digits, AA:BB:CC:DD:EE:FF.' : null}
            onChangeText={SetTyped}
          />
          <Button
            label="Add"
            icon="plus"
            disabled={!Mac}
            onPress={async () => {
              const Result = await AddOne(Mac!);
              if (Result.ok) SetTyped('');
              return Result;
            }}
          />
        </View>
        {Candidates.length ? (
          <Button
            label={`Add ${Candidates.length} ${Candidates.length === 1 ? 'address' : 'addresses'} from client`}
            icon="lan-connect"
            confirm={{
              title: 'Add addresses from the client?',
              message: Candidates.map(
                (Entry) => `${Entry.mac}${Entry.interfaceName ? ` (${Entry.interfaceName})` : ''}`
              ).join('\n'),
              confirmLabel: 'Add',
            }}
            onPress={async () => {
              for (const Entry of Candidates) {
                const Result = await AddOne(Entry.mac);
                if (!Result.ok) return { ok: false, detail: `${Entry.mac}: ${Result.detail}` };
              }
              return { ok: true, detail: 'Added' };
            }}
          />
        ) : (
          <Muted>Every address this client reports is already listed.</Muted>
        )}
      </Card>
    </>
  );
}

// --- Actions: unadopt and replace ----------------------------------------------

/**
 * The foot of a real client's Info tab in Edit mode: hand its slot to a device
 * waiting for adoption, or unadopt it. Both are what the desk keeps on a tab of
 * its own; here they sit apart from everything else, at the bottom, because
 * neither is something to reach by accident.
 */
export function ClientActions({ client }: { client: ClientView }) {
  const { allowed, editMode } = useEditing('clientManagement');
  const Pending = usePendingAdoption();
  const [Picking, SetPicking] = useState(false);
  const Label = client.Nickname || client.Hostname || client.Slug;

  const Replace = (Replacement: string) => {
    const Device = Pending.find((Entry) => Entry.UUID === Replacement);
    Confirm(
      {
        title: `Replace ${Label}?`,
        message: `${Device?.Hostname || Replacement} takes over this client's name, group, settings and monitoring. The machine it replaces is forgotten.`,
        confirmLabel: 'Replace',
      },
      () =>
        void RunReported(() =>
          Change((Controller) => Controller.rpc?.('ReplaceClient', [client.UUID, Replacement]))
        ),
      true
    );
  };

  return (
    <>
      <SectionTitle>Actions</SectionTitle>
      <EditGate allowed={allowed} editMode={editMode} what="clients">
        <Card style={Styles.Form}>
          <Button
            label="Replace with a waiting device"
            icon="swap-horizontal"
            disabled={!Pending.length}
            onPress={() => SetPicking(true)}
          />
          <Muted>
            {Pending.length
              ? 'A device waiting for adoption takes this client’s place and keeps its settings.'
              : 'No device is waiting for adoption. Start ShowTrak Client on the new machine to offer it here.'}
          </Muted>
          <Button
            label="Unadopt"
            icon="link-variant-off"
            tone="danger"
            confirm={{
              title: `Unadopt ${Label}?`,
              message:
                'The client is removed from the workspace with its settings and monitoring. It can be adopted again as a new client.',
              confirmLabel: 'Unadopt',
            }}
            onPress={async () => {
              const Result = await Change((Controller) =>
                Controller.rpc?.('UnadoptClient', [client.UUID])
              );
              if (Result.ok && router.canGoBack()) router.back();
              return Result;
            }}
          />
        </Card>
      </EditGate>
      <OptionSheet
        visible={Picking}
        title="Replace with"
        options={Pending.map((Device) => ({
          value: Device.UUID,
          label: Device.Hostname || Device.UUID,
          detail: [Device.IP, Device.Version].filter(Boolean).join(' · '),
        }))}
        onClose={() => SetPicking(false)}
        onPick={(Value) => {
          SetPicking(false);
          Replace(Value);
        }}
      />
    </>
  );
}

/** Whether the session has the management bridge at all (not in demo mode). */
export function HasBridge(): boolean {
  return !!Session.getController()?.rpc;
}

const Styles = StyleSheet.create({
  Monitor: { alignSelf: 'flex-start' },
  Conditions: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.Small,
    gap: Spacing.Small,
  },
  ConditionBlock: { gap: 6 },
  Condition: { flexDirection: 'row', alignItems: 'center', gap: Spacing.Small, minHeight: 32 },
  Tick: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  ConditionLabel: { flex: 1, fontSize: FontSize.Small },
  ConditionValue: {
    fontSize: FontSize.Small,
    fontWeight: '600',
    textAlign: 'right',
    maxWidth: '55%',
  },
  ValueRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.Small },
  ValueInput: {
    flex: 1,
    minHeight: 40,
    borderWidth: 1,
    borderRadius: Radius.Medium,
    paddingHorizontal: Spacing.Medium,
    fontSize: FontSize.Body,
  },
  Unit: { fontSize: FontSize.Small, minWidth: 32 },
  Choices: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.Small, paddingLeft: 36 },
  Choice: {
    borderWidth: 1,
    borderRadius: Radius.Pill,
    paddingHorizontal: Spacing.Medium,
    paddingVertical: 6,
  },
  ChoiceText: { fontSize: FontSize.Small, fontWeight: '600' },
  Level: { flexDirection: 'row', alignItems: 'center', gap: Spacing.Medium },
  MuteButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  SliderArea: { flex: 1, height: MinTouchTarget, justifyContent: 'center' },
  SliderTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  SliderFill: { height: '100%', borderRadius: 3 },
  SliderThumb: {
    position: 'absolute',
    width: 22,
    height: 22,
    marginLeft: -11,
    borderRadius: 11,
    borderWidth: 2,
  },
  LevelText: { fontSize: FontSize.Small, minWidth: 40, textAlign: 'right' },
  Form: { gap: Spacing.Medium },
  FormButtons: { flexDirection: 'row', gap: Spacing.Small },
  Grow: { flexGrow: 1, flexBasis: 0 },
  IconTap: { padding: 4 },
});
