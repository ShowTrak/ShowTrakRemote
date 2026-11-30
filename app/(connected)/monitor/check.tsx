// Add or edit one check on a monitor: its type, name and address, when it
// reads degraded or offline, and the settings its type declares - drawn from
// the schema the server sends, so a check type added to the server later gets
// an editor here without an app update.
//
// The server replaces a monitor's checks as a whole list. Saving one check
// therefore re-reads the monitor first and sends every check back, the others
// exactly as stored (passwords included, which a remote read does return), so
// a check changed at the desk since this screen opened is not reverted.
//
// Saves are explicit. The desk autosaves as you type; on a phone, mid-show,
// half-typed addresses going live one keystroke at a time is not wanted.

import { useCallback, useMemo, useRef, useState } from 'react';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import type { MonitoringTargetView } from '@showtrak/server-sdk';

import { FormatLatency, FormatWhen } from '../../../src/lib/entity-format';
import {
  ChecksForSave,
  DefaultMethodOf,
  DraftFromCheck,
  FailureThresholdOptions,
  FieldValues,
  InheritedThreshold,
  NewCheckDraft,
  SupportsLatency,
  ThresholdFromPicker,
  UsesAddress,
  ValidateCheck,
  type CheckDraft,
  type MethodSchema,
  type SettingValues,
} from '../../../src/lib/monitor-fields';
import { useClients } from '../../../src/state/hooks';
import { Change } from '../../../src/state/session';
import {
  Button,
  Card,
  EmptyState,
  Muted,
  RunReported,
  ScrollScreen,
  SectionTitle,
  TextField,
} from '../../../src/ui/components';
import {
  EditGate,
  Field,
  NumberField,
  OptionSheet,
  SelectField,
  useEditing,
} from '../../../src/ui/form';
import { FontSize, Spacing, useTheme } from '../../../src/ui/theme';
import { MethodPicker, RpcRead, SettingsFields } from '../../../src/features/editors/fields';

/** What RunMonitoringCheckNow answers: the check's state after running. */
interface CheckRun {
  Online: boolean;
  Degraded: boolean;
  LastError: string | null;
  LastLatencyMs: number | null;
  LastChecked: number | null;
}

export default function CheckEditScreen() {
  const T = useTheme();
  const { target: RawTarget, check: RawCheck } = useLocalSearchParams<{
    target: string;
    check: string;
  }>();
  const TargetId = Number(RawTarget) || 0;
  const CheckId = RawCheck === 'new' ? null : Number(RawCheck) || null;
  const Editing = useEditing('monitoringManagement');
  const Clients = useClients();

  const [Target, SetTarget] = useState<MonitoringTargetView | null>(null);
  const [Methods, SetMethods] = useState<MethodSchema[]>([]);
  const [Draft, SetDraft] = useState<CheckDraft | null>(null);
  const [Dirty, SetDirty] = useState(false);
  const [Failed, SetFailed] = useState<string | null>(null);
  const [LastRun, SetLastRun] = useState<CheckRun | null>(null);
  const [MoveOpen, SetMoveOpen] = useState(false);
  const Filled = useRef(false);

  const Load = useCallback(async () => {
    const [Loaded, AllMethods] = await Promise.all([
      RpcRead<MonitoringTargetView>('GetMonitoringTarget', [TargetId]),
      RpcRead<MethodSchema[]>('GetMonitoringMethods'),
    ]);
    if (!Loaded || !AllMethods) {
      SetFailed('The monitor could not be loaded. It may have been deleted at the desk.');
      return;
    }
    SetTarget(Loaded);
    SetMethods(AllMethods);
    if (Filled.current) return;
    const Stored = CheckId ? Loaded.Checks.find((Check) => Check.CheckID === CheckId) : null;
    if (CheckId && !Stored) {
      SetFailed('This check is no longer on the monitor.');
      return;
    }
    Filled.current = true;
    if (Stored) {
      const Initial = DraftFromCheck(Stored);
      const Method = AllMethods.find((Entry) => Entry.ID === Initial.Method);
      // Held as the editor's values: every declared field present, so the
      // form and the payload agree on what is there.
      SetDraft({ ...Initial, Settings: FieldValues(Method, Initial.Settings) });
    } else {
      SetDraft(NewCheckDraft(DefaultMethodOf(AllMethods)));
    }
  }, [TargetId, CheckId]);

  useFocusEffect(
    useCallback(() => {
      void Load();
    }, [Load])
  );

  // Other monitors this check could move to, from the live list.
  const MoveTargets = useMemo(
    () =>
      Clients.filter((Entry) => Entry.Type === 'monitor' && Entry.UUID !== `monitor:${TargetId}`)
        .map((Entry) => ({
          value: Number(Entry.UUID.slice('monitor:'.length)),
          label: Entry.Nickname || Entry.Slug || Entry.UUID,
        }))
        .filter((Entry) => Number.isFinite(Entry.value) && Entry.value > 0),
    [Clients, TargetId]
  );

  const Title = CheckId ? 'Edit check' : 'Add check';
  const Header = <Stack.Screen options={{ title: Title }} />;

  if (!Editing.allowed) {
    return (
      <ScrollScreen>
        {Header}
        <EditGate allowed={false} editMode={Editing.editMode} what="monitors">
          {null}
        </EditGate>
      </ScrollScreen>
    );
  }
  if (Failed) {
    return (
      <ScrollScreen>
        {Header}
        <EmptyState icon="help-circle-outline" title="Not found" body={Failed} />
      </ScrollScreen>
    );
  }
  if (!Draft || !Target) {
    return (
      <ScrollScreen>
        {Header}
        <Muted>Loading…</Muted>
      </ScrollScreen>
    );
  }

  const Method = Methods.find((Entry) => Entry.ID === Draft.Method);
  const Values = Draft.Settings as SettingValues;
  const Invalid = ValidateCheck(Draft, Method);
  const Stored = CheckId ? Target.Checks.find((Check) => Check.CheckID === CheckId) : null;
  const State = LastRun || Stored || null;

  const Set = (Changes: Partial<CheckDraft>) => {
    SetDraft({ ...Draft, ...Changes });
    SetDirty(true);
  };

  const ChangeMethod = (Id: string) => {
    const Next = Methods.find((Entry) => Entry.ID === Id);
    // Settings both types share carry over; the rest start at their defaults.
    Set({ Method: Id, Settings: FieldValues(Next, Draft.Settings) });
  };

  const Save = async () => {
    if (Invalid) return { ok: false, detail: Invalid };
    // Fresh, because the list sent replaces the monitor's checks whole.
    const Fresh = await RpcRead<MonitoringTargetView>('GetMonitoringTarget', [TargetId]);
    if (!Fresh) return { ok: false, detail: 'The monitor could not be read before saving.' };
    const Result = await Change<MonitoringTargetView>((C) =>
      C.rpc?.('UpdateMonitoringTarget', [
        TargetId,
        { Checks: ChecksForSave(Fresh.Checks, { edit: Draft, method: Method }) },
      ])
    );
    if (!Result.ok) return Result;
    SetDirty(false);
    if (!CheckId) {
      router.back();
      return Result;
    }
    Filled.current = false;
    await Load();
    return Result;
  };

  const Delete = async () => {
    if (!CheckId) return;
    const Fresh = await RpcRead<MonitoringTargetView>('GetMonitoringTarget', [TargetId]);
    if (!Fresh) return { ok: false, detail: 'The monitor could not be read before deleting.' };
    const Result = await Change((C) =>
      C.rpc?.('UpdateMonitoringTarget', [
        TargetId,
        { Checks: ChecksForSave(Fresh.Checks, { remove: CheckId }) },
      ])
    );
    if (Result.ok) router.back();
    return Result;
  };

  const RunNow = async () => {
    if (!CheckId) return;
    // Answers the check's debug view, or nothing when it could not run.
    const Result = await RpcRead<CheckRun>('RunMonitoringCheckNow', [CheckId]);
    if (!Result) return { ok: false, detail: 'The check could not be run.' };
    SetLastRun(Result);
    return { ok: true };
  };

  const Inherited = InheritedThreshold(Target, 'check');
  const StateColour = !State?.LastChecked
    ? T.TextMuted
    : !State.Online
      ? T.Status.OFFLINE
      : State.Degraded
        ? T.Status.DEGRADED
        : T.Status.ONLINE;
  const StateWord = !State?.LastChecked
    ? 'Not checked yet'
    : !State.Online
      ? 'Offline'
      : State.Degraded
        ? 'Degraded'
        : 'Online';

  return (
    <>
      {Header}
      <ScrollScreen>
        <Text style={[Styles.Context, { color: T.TextMuted }]} numberOfLines={1}>
          On {Target.Nickname}
        </Text>

        {CheckId ? (
          <Card style={Styles.Form}>
            <View style={Styles.StateRow}>
              <View style={[Styles.Dot, { backgroundColor: StateColour }]} />
              <Text style={[Styles.StateWord, { color: StateColour }]}>{StateWord}</Text>
              {State?.LastLatencyMs != null ? (
                <Text style={[Styles.Small, { color: T.TextMuted }]}>
                  {FormatLatency(State.LastLatencyMs)}
                </Text>
              ) : null}
            </View>
            {State?.LastError ? (
              <Text style={[Styles.Small, { color: T.TextMuted }]} selectable>
                {State.LastError}
              </Text>
            ) : null}
            {State?.LastChecked ? (
              <Text style={[Styles.Small, { color: T.TextMuted }]}>
                Checked {FormatWhen(State.LastChecked)}
              </Text>
            ) : null}
            <Button label="Run check now" icon="play-circle-outline" small onPress={RunNow} />
            {Dirty ? <Muted>Runs with the saved settings, not unsaved changes.</Muted> : null}
          </Card>
        ) : null}

        <SectionTitle>Check</SectionTitle>
        <Card style={Styles.Form}>
          <MethodPicker methods={Methods} value={Draft.Method} onChange={ChangeMethod} />
          {Method?.Info?.Summary ? <Muted>{Method.Info.Summary}</Muted> : null}
          {Method?.Info?.Setup?.length ? (
            <Muted>{Method.Info.Setup.map((Step) => `• ${Step}`).join('\n')}</Muted>
          ) : null}
          <Field label="Name">
            <TextField
              value={Draft.Name}
              onChangeText={(Name) => Set({ Name })}
              maxLength={64}
              placeholder={Method?.Name || 'Optional'}
              accessibilityLabel="Name"
            />
          </Field>
          {UsesAddress(Method) ? (
            <Field label="Address *" hint="An IP address or hostname.">
              <TextField
                value={Draft.Address}
                onChangeText={(Address) => Set({ Address })}
                maxLength={253}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                placeholder="10.0.0.20"
                accessibilityLabel="Address"
              />
            </Field>
          ) : null}
          {SupportsLatency(Method) ? (
            <NumberField
              label="Degraded above"
              hint="Reads degraded when a reply takes longer than this. 0 turns it off."
              value={Draft.DegradedThresholdMs}
              onChange={(Ms) => Set({ DegradedThresholdMs: Ms ?? 0 })}
              unit="ms"
              min={0}
              max={600000}
            />
          ) : null}
          <SelectField
            label="Failures before offline"
            value={Draft.FailureThreshold ?? 0}
            options={FailureThresholdOptions('Monitor default', Inherited)}
            onChange={(Next) => Set({ FailureThreshold: ThresholdFromPicker(Next) })}
          />
        </Card>

        <SectionTitle>Settings</SectionTitle>
        <Card style={Styles.Form}>
          <SettingsFields
            key={Draft.Method}
            method={Method}
            values={Values}
            onChange={(Key, Next) => Set({ Settings: { ...Draft.Settings, [Key]: Next } })}
          />
        </Card>

        {Invalid ? <Muted style={{ color: T.Danger }}>{Invalid}</Muted> : null}
        <Button
          label={CheckId ? 'Save check' : 'Add check'}
          icon="content-save-outline"
          tone="primary"
          disabled={!!Invalid || (!!CheckId && !Dirty)}
          onPress={Save}
        />

        {CheckId ? (
          <>
            <SectionTitle>More</SectionTitle>
            {MoveTargets.length ? (
              <Button
                label="Move to another monitor"
                icon="swap-horizontal"
                onPress={() => SetMoveOpen(true)}
              />
            ) : null}
            <Button
              label="Delete check"
              icon="trash-can-outline"
              tone="danger"
              confirm={{
                title: 'Delete this check?',
                message: 'Its history is removed too. This cannot be undone.',
                confirmLabel: 'Delete',
              }}
              onPress={Delete}
            />
          </>
        ) : null}
      </ScrollScreen>

      <OptionSheet
        visible={MoveOpen}
        title="Move to"
        options={MoveTargets}
        onClose={() => SetMoveOpen(false)}
        onPick={(To) => {
          SetMoveOpen(false);
          void RunReported(async () => {
            const Result = await Change((C) => C.rpc?.('MoveMonitoringCheck', [CheckId, To]));
            // It now lives on the other monitor; this one's editor has nothing to show.
            if (Result.ok) router.back();
            return Result;
          });
        }}
      />
    </>
  );
}

const Styles = StyleSheet.create({
  Form: { gap: Spacing.Medium },
  Context: { fontSize: FontSize.Small, fontWeight: '600' },
  StateRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.Small },
  Dot: { width: 10, height: 10, borderRadius: 5 },
  StateWord: { fontSize: FontSize.Body, fontWeight: '700', flex: 1 },
  Small: { fontSize: FontSize.Caption },
});
