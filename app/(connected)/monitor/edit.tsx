// Add or edit a monitor: its name, how often it checks, how many failures it
// takes to go offline, its group and slug - and the list of its checks, each
// of which opens the check editor.
//
// A new monitor is created with no checks (as on the desk, checks hang off a
// monitor that exists), then this screen becomes its editor so the first check
// can be added straight away.
//
// Saving the monitor's own settings never sends its checks: an update without
// them leaves them alone, so a rename from a phone holding an old copy cannot
// undo a check edit made at the desk a moment ago.

import { useCallback, useRef, useState } from 'react';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { StyleSheet } from 'react-native';
import type { MonitoringTargetView } from '@showtrak/server-sdk';

import { FormatInterval } from '../../../src/lib/entity-format';
import {
  FailureThresholdOptions,
  InheritedThreshold,
  TargetPayload,
  ThresholdFromPicker,
  UsesAddress,
  ValidateTarget,
  type MethodSchema,
  type TargetDraft,
} from '../../../src/lib/monitor-fields';
import { Change } from '../../../src/state/session';
import {
  Button,
  Card,
  EmptyState,
  IconDisc,
  ListCard,
  ListRow,
  Muted,
  ScrollScreen,
  SectionTitle,
  TextField,
} from '../../../src/ui/components';
import { EditGate, Field, NumberField, SelectField, useEditing } from '../../../src/ui/form';
import { Spacing, useTheme } from '../../../src/ui/theme';
import { GroupSelect, RpcRead } from '../../../src/features/editors/fields';

export default function MonitorEditScreen() {
  const T = useTheme();
  const { id: RawId } = useLocalSearchParams<{ id?: string }>();
  const TargetId = Number(RawId) || null;
  const Editing = useEditing('monitoringManagement');
  const [Target, SetTarget] = useState<MonitoringTargetView | null>(null);
  const [Methods, SetMethods] = useState<MethodSchema[]>([]);
  const [Draft, SetDraft] = useState<TargetDraft | null>(
    TargetId
      ? null
      : { Nickname: '', Interval: 30_000, GroupID: null, FailureThreshold: null, Slug: '' }
  );
  const [Failed, SetFailed] = useState(false);
  // The draft is filled once per monitor; later reloads (back from a check)
  // refresh the check list without throwing away what is being typed.
  const FilledFor = useRef<number | null>(null);

  const Load = useCallback(async () => {
    const [Loaded, AllMethods] = await Promise.all([
      TargetId ? RpcRead<MonitoringTargetView>('GetMonitoringTarget', [TargetId]) : null,
      RpcRead<MethodSchema[]>('GetMonitoringMethods'),
    ]);
    SetMethods(AllMethods || []);
    if (!TargetId) return;
    if (!Loaded) {
      SetFailed(true);
      return;
    }
    SetFailed(false);
    SetTarget(Loaded);
    if (FilledFor.current !== TargetId) {
      FilledFor.current = TargetId;
      SetDraft({
        Nickname: Loaded.Nickname || '',
        Interval: Number(Loaded.Interval) || 30_000,
        GroupID: Loaded.GroupID ?? null,
        FailureThreshold: Loaded.FailureThreshold ?? null,
        Slug: Loaded.Slug || '',
      });
    }
  }, [TargetId]);

  useFocusEffect(
    useCallback(() => {
      void Load();
    }, [Load])
  );

  const Title = TargetId ? 'Edit monitor' : 'Add monitor';

  if (!Editing.allowed) {
    return (
      <ScrollScreen>
        <Stack.Screen options={{ title: Title }} />
        <EditGate allowed={false} editMode={Editing.editMode} what="monitors">
          {null}
        </EditGate>
      </ScrollScreen>
    );
  }
  if (Failed) {
    return (
      <ScrollScreen>
        <Stack.Screen options={{ title: Title }} />
        <EmptyState
          icon="help-circle-outline"
          title="Monitor not found"
          body="It may have been deleted at the desk."
        />
      </ScrollScreen>
    );
  }
  if (!Draft) {
    return (
      <ScrollScreen>
        <Stack.Screen options={{ title: Title }} />
        <Muted>Loading…</Muted>
      </ScrollScreen>
    );
  }

  const Set = (Changes: Partial<TargetDraft>) => SetDraft({ ...Draft, ...Changes });
  const Invalid = ValidateTarget(Draft);
  const Inherited = InheritedThreshold(Target, 'monitor');
  const MethodName = (Id: string) => Methods.find((Method) => Method.ID === Id)?.Name || Id;

  const Save = async () => {
    if (Invalid) return { ok: false, detail: Invalid };
    if (!TargetId) {
      const Result = await Change<MonitoringTargetView>((C) =>
        C.rpc?.('CreateMonitoringTarget', [{ ...TargetPayload(Draft, null), Checks: [] }])
      );
      if (Result.ok && Result.data?.TargetID) {
        // Becomes this monitor's editor, ready for its first check.
        router.replace({
          pathname: '/monitor/edit',
          params: { id: String(Result.data.TargetID) },
        });
      }
      return Result;
    }
    const Result = await Change((C) =>
      C.rpc?.('UpdateMonitoringTarget', [TargetId, TargetPayload(Draft, Target?.Slug ?? null)])
    );
    if (!Result.ok) return Result;
    const NewSlug = Draft.Slug.trim();
    if (NewSlug && NewSlug !== (Target?.Slug || '')) {
      // The slug is the entity screen's address, so the one behind this is
      // gone; start again from the list at the new one, with this on top.
      router.dismissAll();
      router.push(`/client/${encodeURIComponent(NewSlug)}`);
      return Result;
    }
    FilledFor.current = null;
    await Load();
    return Result;
  };

  return (
    <>
      <Stack.Screen options={{ title: Title }} />
      <ScrollScreen>
        <SectionTitle>Monitor</SectionTitle>
        <Card style={Styles.Form}>
          <Field label="Name">
            <TextField
              value={Draft.Nickname}
              onChangeText={(Nickname) => Set({ Nickname })}
              maxLength={64}
              placeholder="Projector Rack"
              accessibilityLabel="Name"
            />
          </Field>
          <NumberField
            label="Check interval"
            hint={`Every ${FormatInterval(Draft.Interval)}. Between 3 and 300 seconds.`}
            value={Math.round(Draft.Interval / 1000)}
            onChange={(Seconds) => Set({ Interval: (Seconds ?? 0) * 1000 })}
            unit="s"
            min={3}
            max={300}
          />
          <SelectField
            label="Failures before offline"
            hint="How many checks in a row must fail before this monitor reads offline. Each check can override it."
            value={Draft.FailureThreshold ?? 0}
            options={FailureThresholdOptions('Default', Inherited)}
            onChange={(Next) => Set({ FailureThreshold: ThresholdFromPicker(Next) })}
          />
          <GroupSelect value={Draft.GroupID} onChange={(GroupID) => Set({ GroupID })} />
          {TargetId ? (
            <Field label="Slug (API / OSC address)">
              <TextField
                value={Draft.Slug}
                onChangeText={(Slug) => Set({ Slug })}
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel="Slug"
              />
            </Field>
          ) : null}
          {Invalid && Draft.Nickname ? <Muted style={{ color: T.Danger }}>{Invalid}</Muted> : null}
          <Button
            label={TargetId ? 'Save' : 'Create monitor'}
            icon="content-save-outline"
            tone="primary"
            disabled={!!Invalid}
            onPress={Save}
          />
        </Card>

        {TargetId && Target ? (
          <>
            <SectionTitle>Checks</SectionTitle>
            <ListCard>
              {Target.Checks.map((Check) => (
                <ListRow
                  key={Check.CheckID}
                  title={Check.Name || MethodName(Check.Method)}
                  subtitle={[
                    MethodName(Check.Method),
                    UsesAddress(Methods.find((M) => M.ID === Check.Method)) ? Check.Address : null,
                    Check.LastChecked == null
                      ? 'Not checked yet'
                      : !Check.Online
                        ? 'Offline'
                        : Check.Degraded
                          ? 'Degraded'
                          : 'Online',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  left={
                    <IconDisc
                      name="pulse"
                      colour={
                        Check.LastChecked == null
                          ? T.TextMuted
                          : !Check.Online
                            ? T.Status.OFFLINE
                            : Check.Degraded
                              ? T.Status.DEGRADED
                              : T.Status.ONLINE
                      }
                    />
                  }
                  onPress={() =>
                    router.push({
                      pathname: '/monitor/check',
                      params: { target: String(TargetId), check: String(Check.CheckID) },
                    })
                  }
                />
              ))}
              <ListRow
                title="Add check"
                left={<IconDisc name="plus" colour={T.Accent} />}
                onPress={() =>
                  router.push({
                    pathname: '/monitor/check',
                    params: { target: String(TargetId), check: 'new' },
                  })
                }
                last
              />
            </ListCard>
            {!Target.Checks.length ? (
              <Muted>A monitor with no checks reads as degraded until one is added.</Muted>
            ) : (
              <Button
                label="Run all checks now"
                icon="play-circle-outline"
                onPress={async () => {
                  const Result = await RpcRead<MonitoringTargetView>('RunAllMonitoringChecksNow', [
                    TargetId,
                  ]);
                  if (!Result) return { ok: false, detail: 'The checks could not be run.' };
                  SetTarget(Result);
                  return { ok: true };
                }}
              />
            )}

            <SectionTitle>Danger zone</SectionTitle>
            <Button
              label="Delete monitor"
              icon="trash-can-outline"
              tone="danger"
              confirm={{
                title: `Delete "${Target.Nickname}"?`,
                message:
                  'The monitor, its checks and their history are removed. This cannot be undone.',
                confirmLabel: 'Delete',
              }}
              onPress={async () => {
                const Result = await Change((C) => C.rpc?.('DeleteMonitoringTarget', [TargetId]));
                // Its entity screen is behind this one and now shows nothing.
                if (Result.ok) router.dismissAll();
                return Result;
              }}
            />
          </>
        ) : null}
      </ScrollScreen>
    </>
  );
}

const Styles = StyleSheet.create({
  Form: { gap: Spacing.Medium },
});
