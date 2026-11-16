// Add or edit a FreeKiosk terminal: where it is (address and port), its API
// key, title, slug and group, how often it is polled and how long a poll may
// take, and which display mode it is set up in.
//
// The API key never comes back from the server to a remote device: the form
// knows only whether one is set. So the choice is explicit — keep the stored
// key, set a new one, or clear it — and keeping it sends nothing at all.
//
// The terminal's alarm conditions live in the same Settings object as its
// display mode, and the server replaces that object whole. Saving re-reads the
// terminal first and merges the display mode over what is stored, so the
// conditions set on its reading tabs survive a rename.

import { useCallback, useState } from 'react';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { StyleSheet } from 'react-native';
import type { FreeKioskTerminalView } from '@showtrak/server-sdk';

import {
  KIOSK_DISPLAY_MODES,
  KIOSK_POLL_MAX_S,
  KIOSK_POLL_MIN_S,
  KIOSK_TIMEOUT_MAX_S,
  KIOSK_TIMEOUT_MIN_S,
  KioskDraftOf,
  KioskPayload,
  ValidateKiosk,
  type ApiKeyChange,
  type KioskDraft,
} from '../../../src/lib/entity-editors';
import { Change } from '../../../src/state/session';
import {
  Button,
  Card,
  EmptyState,
  Muted,
  ScrollScreen,
  SectionTitle,
  Segmented,
  TextField,
} from '../../../src/ui/components';
import { EditGate, Field, NumberField, SelectField, useEditing } from '../../../src/ui/form';
import { Spacing, useTheme } from '../../../src/ui/theme';
import { GroupSelect, RpcRead } from '../../../src/features/editors/fields';

type Source = Partial<FreeKioskTerminalView> & { Settings?: Record<string, unknown> };

export default function KioskEditScreen() {
  const T = useTheme();
  const { uuid: RawUuid } = useLocalSearchParams<{ uuid?: string }>();
  const Uuid = RawUuid ? String(RawUuid) : null;
  const Editing = useEditing('monitoringManagement');
  const [Draft, SetDraft] = useState<KioskDraft | null>(null);
  const [Loaded, SetLoaded] = useState<Source | null>(null);
  const [Failed, SetFailed] = useState(false);

  const Load = useCallback(async () => {
    const Read = Uuid
      ? await RpcRead<Source>('GetFreeKioskTerminal', [Uuid])
      : await RpcRead<Source>('GenerateFreeKioskTerminalDefaults');
    if (!Read) {
      SetFailed(true);
      return;
    }
    SetLoaded(Read);
    SetDraft((Current) => Current ?? KioskDraftOf(Read));
  }, [Uuid]);

  useFocusEffect(
    useCallback(() => {
      void Load();
    }, [Load])
  );

  const Title = Uuid ? 'Edit terminal' : 'Add FreeKiosk terminal';
  const Header = <Stack.Screen options={{ title: Title }} />;

  if (!Editing.allowed) {
    return (
      <ScrollScreen>
        {Header}
        <EditGate allowed={false} editMode={Editing.editMode} what="FreeKiosk terminals">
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
          title={Uuid ? 'Terminal not found' : 'Could not start a new terminal'}
          body={Uuid ? 'It may have been deleted at the desk.' : 'The server did not answer.'}
        />
      </ScrollScreen>
    );
  }
  if (!Draft || !Loaded) {
    return (
      <ScrollScreen>
        {Header}
        <Muted>Loading…</Muted>
      </ScrollScreen>
    );
  }

  const Set = (Changes: Partial<KioskDraft>) => SetDraft({ ...Draft, ...Changes });
  const Invalid = ValidateKiosk(Draft);
  const HasKey = !!Loaded.HasApiKey;
  const KeyChoices: Array<{ value: ApiKeyChange; label: string }> = HasKey
    ? [
        { value: 'keep', label: 'Keep' },
        { value: 'set', label: 'Replace' },
        { value: 'clear', label: 'Clear' },
      ]
    : [
        { value: 'keep', label: 'None' },
        { value: 'set', label: 'Set' },
      ];

  const Save = async () => {
    if (Invalid) return { ok: false, detail: Invalid };
    if (!Uuid) {
      const Result = await Change<FreeKioskTerminalView>((C) =>
        C.rpc?.('CreateFreeKioskTerminal', [KioskPayload(Draft, Loaded.Settings, false)])
      );
      if (Result.ok && Result.data) {
        router.replace(
          `/client/${encodeURIComponent(Result.data.Slug || `kiosk:${Result.data.UUID}`)}`
        );
      }
      return Result;
    }
    // Fresh, because Settings is replaced whole and holds every alarm condition.
    const Fresh = await RpcRead<Source>('GetFreeKioskTerminal', [Uuid]);
    if (!Fresh) return { ok: false, detail: 'The terminal could not be read before saving.' };
    const Result = await Change((C) =>
      C.rpc?.('UpdateFreeKioskTerminal', [Uuid, KioskPayload(Draft, Fresh.Settings, true)])
    );
    if (Result.ok) {
      const NewSlug = Draft.Slug.trim();
      if (!NewSlug || NewSlug === (Loaded.Slug || '')) router.back();
      else {
        // The slug is the entity screen's address, so start again at the new one.
        router.dismissAll();
        router.push(`/client/${encodeURIComponent(NewSlug)}`);
      }
    }
    return Result;
  };

  return (
    <>
      {Header}
      <ScrollScreen>
        <SectionTitle>Connection</SectionTitle>
        <Card style={Styles.Form}>
          <Field label="IP address or hostname *" hint="Without http://.">
            <TextField
              value={Draft.Address}
              onChangeText={(Address) => Set({ Address })}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              placeholder="10.0.0.40"
              accessibilityLabel="IP address or hostname"
            />
          </Field>
          <NumberField
            label="Port"
            value={Draft.Port}
            onChange={(Port) => Set({ Port })}
            min={1}
            max={65535}
          />
          <Field
            label="API key"
            hint={
              HasKey
                ? 'A key is set. It is never shown; keep it, replace it, or clear it.'
                : 'The key from FreeKiosk’s REST API settings, if it has one.'
            }
          >
            <Segmented
              options={KeyChoices}
              value={Draft.ApiKeyChange}
              onChange={(ApiKeyChange) => Set({ ApiKeyChange })}
            />
            {Draft.ApiKeyChange === 'set' ? (
              <TextField
                value={Draft.ApiKey}
                onChangeText={(ApiKey) => Set({ ApiKey })}
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
                // Not the operator's password: keep iOS from offering to save it.
                textContentType="oneTimeCode"
                autoComplete="off"
                placeholder="New API key"
                accessibilityLabel="New API key"
              />
            ) : null}
          </Field>
        </Card>

        <SectionTitle>Terminal</SectionTitle>
        <Card style={Styles.Form}>
          <Field label="Title" hint="The address is used when this is blank.">
            <TextField
              value={Draft.Nickname}
              onChangeText={(Nickname) => Set({ Nickname })}
              maxLength={64}
              accessibilityLabel="Title"
            />
          </Field>
          {Uuid ? (
            <Field label="Slug (API / OSC address)">
              <TextField
                value={Draft.Slug}
                onChangeText={(Slug) => Set({ Slug })}
                maxLength={64}
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel="Slug"
              />
            </Field>
          ) : null}
          <GroupSelect value={Draft.GroupID} onChange={(GroupID) => Set({ GroupID })} />
          <SelectField
            label="Display mode"
            hint="What the terminal is set up to show. FreeKiosk cannot report it, so ShowTrak has to be told; it decides which readings and controls apply."
            value={Draft.DisplayMode}
            options={KIOSK_DISPLAY_MODES}
            onChange={(DisplayMode) => Set({ DisplayMode })}
          />
          <NumberField
            label="Poll interval"
            value={Draft.PollSeconds}
            onChange={(PollSeconds) => Set({ PollSeconds })}
            unit="s"
            min={KIOSK_POLL_MIN_S}
            max={KIOSK_POLL_MAX_S}
          />
          <NumberField
            label="Request timeout"
            value={Draft.TimeoutSeconds}
            onChange={(TimeoutSeconds) => Set({ TimeoutSeconds })}
            unit="s"
            min={KIOSK_TIMEOUT_MIN_S}
            max={KIOSK_TIMEOUT_MAX_S}
          />
        </Card>

        {Invalid && Draft.Address.trim() ? (
          <Muted style={{ color: T.Danger }}>{Invalid}</Muted>
        ) : null}
        <Button
          label={Uuid ? 'Save' : 'Create terminal'}
          icon="content-save-outline"
          tone="primary"
          disabled={!!Invalid}
          onPress={Save}
        />

        {Uuid ? (
          <>
            <SectionTitle>More</SectionTitle>
            <Button
              label="Poll now"
              icon="refresh"
              onPress={async () => {
                const Result = await Change<{
                  Succeeded: number;
                  Results: Array<{ Success: boolean; Error: string | null }>;
                }>((C) => C.rpc?.('FreeKiosk:RunNow', [[Uuid]]));
                if (!Result.ok) return Result;
                if (Result.data?.Succeeded) return { ok: true };
                const Reason = Result.data?.Results.find((Entry) => !Entry.Success)?.Error;
                return { ok: false, detail: Reason || 'No response from the device.' };
              }}
            />
            <Button
              label="Delete terminal"
              icon="trash-can-outline"
              tone="danger"
              confirm={{
                title: `Delete "${Draft.Nickname || Draft.Address}"?`,
                message: 'Its history is removed too. This cannot be undone.',
                confirmLabel: 'Delete',
              }}
              onPress={async () => {
                const Result = await Change((C) => C.rpc?.('DeleteFreeKioskTerminal', [Uuid]));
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
