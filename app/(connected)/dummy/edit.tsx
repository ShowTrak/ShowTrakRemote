// Add or edit a dummy client: its ID (which is also its API / OSC address),
// title, group and how often it must check in before reading offline.
//
// A new dummy starts from the server's own suggested defaults, so the ID it is
// offered is one the server will accept and is not already taken.

import { useCallback, useState } from 'react';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { StyleSheet } from 'react-native';
import type { DummyClientView } from '@showtrak/server-sdk';

import {
  DUMMY_INTERVAL_MAX_S,
  DUMMY_INTERVAL_MIN_S,
  DummyDraftOf,
  DummyPayload,
  ValidateDummy,
  type DummyDraft,
} from '../../../src/lib/entity-editors';
import { Change } from '../../../src/state/session';
import {
  Button,
  Card,
  EmptyState,
  Muted,
  ScrollScreen,
  SectionTitle,
  TextField,
} from '../../../src/ui/components';
import { EditGate, Field, NumberField, useEditing } from '../../../src/ui/form';
import { Spacing, useTheme } from '../../../src/ui/theme';
import { GroupSelect, RpcRead } from '../../../src/features/editors/fields';

export default function DummyEditScreen() {
  const T = useTheme();
  const { uuid: RawUuid } = useLocalSearchParams<{ uuid?: string }>();
  const Uuid = RawUuid ? String(RawUuid) : null;
  const Editing = useEditing('monitoringManagement');
  const [Draft, SetDraft] = useState<DummyDraft | null>(null);
  const [Failed, SetFailed] = useState(false);
  const [OriginalId, SetOriginalId] = useState('');

  const Load = useCallback(async () => {
    const Source = Uuid
      ? await RpcRead<DummyClientView>('GetDummyClient', [Uuid])
      : await RpcRead<Partial<DummyClientView>>('GenerateDummyClientDefaults');
    if (!Source) {
      SetFailed(true);
      return;
    }
    SetOriginalId((Current) => Current || Source.DummyID || '');
    SetDraft((Current) => Current ?? DummyDraftOf(Source));
  }, [Uuid]);

  useFocusEffect(
    useCallback(() => {
      void Load();
    }, [Load])
  );

  const Title = Uuid ? 'Edit dummy client' : 'Add dummy client';
  const Header = <Stack.Screen options={{ title: Title }} />;

  if (!Editing.allowed) {
    return (
      <ScrollScreen>
        {Header}
        <EditGate allowed={false} editMode={Editing.editMode} what="dummy clients">
          {null}
        </EditGate>
      </ScrollScreen>
    );
  }
  if (Failed) {
    return (
      <ScrollScreen>
        {Header}
        <EmptyState
          icon="help-circle-outline"
          title={Uuid ? 'Dummy client not found' : 'Could not start a new dummy client'}
          body={Uuid ? 'It may have been deleted at the desk.' : 'The server did not answer.'}
        />
      </ScrollScreen>
    );
  }
  if (!Draft) {
    return (
      <ScrollScreen>
        {Header}
        <Muted>Loading…</Muted>
      </ScrollScreen>
    );
  }

  const Set = (Changes: Partial<DummyDraft>) => SetDraft({ ...Draft, ...Changes });
  const Invalid = ValidateDummy(Draft);

  const Save = async () => {
    if (Invalid) return { ok: false, detail: Invalid };
    if (!Uuid) {
      const Result = await Change<DummyClientView>((C) =>
        C.rpc?.('CreateDummyClient', [DummyPayload(Draft)])
      );
      if (Result.ok) {
        // Straight to the new dummy, in place of this form.
        const Slug = Result.data?.DummyID || Draft.DummyID;
        router.replace(`/client/${encodeURIComponent(Slug)}`);
      }
      return Result;
    }
    const Result = await Change((C) => C.rpc?.('UpdateDummyClient', [Uuid, DummyPayload(Draft)]));
    if (Result.ok) {
      const NewId = Draft.DummyID.trim();
      if (NewId === OriginalId) router.back();
      else {
        // The ID is its slug, so the screen behind this one is at an address
        // that no longer exists. Start again from the list, at the new one.
        router.dismissAll();
        router.push(`/client/${encodeURIComponent(NewId)}`);
      }
    }
    return Result;
  };

  return (
    <>
      {Header}
      <ScrollScreen>
        <SectionTitle>Dummy client</SectionTitle>
        <Card style={Styles.Form}>
          <Field
            label="ID (API / OSC address)"
            hint="Letters, numbers, - and _. Whatever sends its heartbeat uses this."
          >
            <TextField
              value={Draft.DummyID}
              onChangeText={(DummyID) => Set({ DummyID })}
              maxLength={64}
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="ID"
            />
          </Field>
          <Field label="Title">
            <TextField
              value={Draft.Nickname}
              onChangeText={(Nickname) => Set({ Nickname })}
              maxLength={64}
              accessibilityLabel="Title"
            />
          </Field>
          <GroupSelect value={Draft.GroupID} onChange={(GroupID) => Set({ GroupID })} />
          <NumberField
            label="Heartbeat interval"
            hint="It reads offline when no heartbeat arrives within this long."
            value={Draft.IntervalSeconds}
            onChange={(IntervalSeconds) => Set({ IntervalSeconds })}
            unit="s"
            min={DUMMY_INTERVAL_MIN_S}
            max={DUMMY_INTERVAL_MAX_S}
          />
          {Invalid ? <Muted style={{ color: T.Danger }}>{Invalid}</Muted> : null}
          <Button
            label={Uuid ? 'Save' : 'Create dummy client'}
            icon="content-save-outline"
            tone="primary"
            disabled={!!Invalid}
            onPress={Save}
          />
        </Card>

        {Uuid ? (
          <>
            <SectionTitle>Danger zone</SectionTitle>
            <Button
              label="Delete dummy client"
              icon="trash-can-outline"
              tone="danger"
              confirm={{
                title: `Delete "${Draft.Nickname || Draft.DummyID}"?`,
                message: 'Its history is removed too. This cannot be undone.',
                confirmLabel: 'Delete',
              }}
              onPress={async () => {
                const Result = await Change((C) => C.rpc?.('DeleteDummyClient', [Uuid]));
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
