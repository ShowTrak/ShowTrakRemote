// Bringing machines into the workspace: the devices waiting for adoption, and
// empty slots reserved for machines not yet on the network.
//
// The waiting lane is the desk's: in Edit mode, a device running ShowTrak
// Client that the server has seen but not adopted is listed above the groups,
// with Adopt and Identify. Identify is how you tell which of three identical
// machines on a trolley is which before giving it a name, so it is offered
// whenever this device may identify, even where it may not adopt.
//
// Pending devices are not clients yet, so they have no slug: identify goes by
// UUID over the management bridge, not the slug-addressed control command.

import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { PendingAdoptionView } from '@showtrak/server-sdk';

import { BuildUnassignedRequest } from '../lib/client-edit';
import { useCapabilities, useMode, usePendingAdoption } from '../state/hooks';
import { Change, RefusalText } from '../state/session';
import {
  Badge,
  Button,
  IconDisc,
  ListCard,
  ListRow,
  Muted,
  SectionTitle,
  TextField,
} from '../ui/components';
import { Field } from '../ui/form';
import { FontSize, Spacing, useTheme } from '../ui/theme';

/**
 * The "Waiting for adoption" section of the Clients tab. Nothing at all in
 * Show mode or when no device is waiting, as on the desk.
 */
export function PendingAdoptionSection() {
  const Mode = useMode();
  const Pending = usePendingAdoption();
  const Capabilities = useCapabilities();
  if (Mode !== 'EDIT' || !Pending.length) return null;
  return (
    <View style={Styles.Section}>
      <SectionTitle>Waiting for adoption</SectionTitle>
      <ListCard>
        {Pending.map((Device, Index) => (
          <PendingRow
            key={Device.UUID}
            device={Device}
            canAdopt={Capabilities.clientManagement}
            canIdentify={Capabilities.identify}
            last={Index === Pending.length - 1}
          />
        ))}
      </ListCard>
      {!Capabilities.clientManagement ? (
        <Muted style={Styles.Note}>
          Adopting is switched off for ShowTrak Remote on this server. It can be enabled under
          ShowTrak Remote Permissions in its Settings.
        </Muted>
      ) : null}
    </View>
  );
}

function PendingRow({
  device,
  canAdopt,
  canIdentify,
  last,
}: {
  device: PendingAdoptionView;
  canAdopt: boolean;
  canIdentify: boolean;
  last: boolean;
}) {
  const T = useTheme();
  const Adopting = device.State === 'Adopting';
  return (
    <View
      style={[
        Styles.Row,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: T.Border },
      ]}
    >
      <ListRow
        title={device.Hostname || device.UUID}
        subtitle={[device.IP, device.Version ? `v${device.Version}` : null]
          .filter(Boolean)
          .join(' · ')}
        left={
          <IconDisc
            name={device.Identifying ? 'access-point' : 'monitor-arrow-down'}
            colour={device.Identifying ? T.Accent : T.Info}
          />
        }
        right={
          Adopting ? (
            <Badge color={T.Accent}>Adopting</Badge>
          ) : device.Identifying ? (
            <Badge color={T.Accent}>Identifying</Badge>
          ) : null
        }
        chevron={false}
        last
      />
      <View style={Styles.Buttons}>
        {canIdentify ? (
          <Button
            small
            style={Styles.Button}
            label={device.Identifying ? 'Stop' : 'Identify'}
            icon={device.Identifying ? 'close-circle-outline' : 'access-point'}
            onPress={() =>
              Change((Controller) =>
                Controller.rpc?.(device.Identifying ? 'StopIdentifyingClient' : 'IdentifyClient', [
                  device.UUID,
                ])
              )
            }
          />
        ) : null}
        {canAdopt ? (
          <Button
            small
            tone="primary"
            style={Styles.Button}
            label="Adopt"
            icon="plus-circle-outline"
            disabled={Adopting}
            onPress={() => Change((Controller) => Controller.rpc?.('AdoptDevice', [device.UUID]))}
          />
        ) : null}
      </View>
    </View>
  );
}

/**
 * Reserve empty client slots: placeholders named and grouped ahead of time,
 * which a machine waiting for adoption later replaces. The server may have the
 * feature switched off in its settings, and says so when asked.
 */
export function CreateUnassignedSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const T = useTheme();
  const Insets = useSafeAreaInsets();
  const [Name, SetName] = useState('');
  const [Count, SetCount] = useState('1');
  const Request = BuildUnassignedRequest(Name, Count);
  const Close = () => {
    SetName('');
    SetCount('1');
    onClose();
  };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={Close}>
      <Pressable style={Styles.Backdrop} onPress={Close} accessibilityLabel="Dismiss" />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={Styles.SheetWrap}
        pointerEvents="box-none"
      >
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
          <SectionTitle>Add unassigned clients</SectionTitle>
          <Muted>
            Empty slots, named and ready to be grouped and monitored. Replace one with a device
            waiting for adoption when the machine arrives.
          </Muted>
          <Field label="Name">
            <TextField
              value={Name}
              placeholder="Stage PC"
              autoFocus
              accessibilityLabel="Name"
              onChangeText={SetName}
            />
          </Field>
          <Field label="How many" hint="Several are numbered after the name.">
            <TextField
              value={Count}
              keyboardType="number-pad"
              accessibilityLabel="How many"
              onChangeText={SetCount}
            />
          </Field>
          {Name.trim() && 'error' in Request ? (
            <Muted style={{ color: T.Danger }}>{Request.error}</Muted>
          ) : null}
          <View style={Styles.Buttons}>
            <Button label="Cancel" tone="ghost" style={Styles.Button} onPress={Close} />
            <Button
              label="Add"
              tone="primary"
              icon="plus"
              style={Styles.Button}
              disabled={'error' in Request}
              onPress={async () => {
                if ('error' in Request) return { ok: false, detail: Request.error };
                const Result = await Change<number>((Controller) =>
                  Controller.rpc?.('CreateUnassignedClients', [Request.payload])
                );
                if (Result.ok) Close();
                if (Result.ok) {
                  return { ok: true, detail: `Added ${Result.data ?? Request.payload.Count}` };
                }
                // This one has two switches: the permission, and the feature
                // itself, which is off unless enabled in the server's settings.
                // The generic refusal names only the first.
                return Result.detail === RefusalText('forbidden')
                  ? {
                      ok: false,
                      detail:
                        'Unassigned clients are switched off on this server, or ShowTrak Remote may not create them. Both are in the server’s Settings.',
                    }
                  : Result;
              }}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const Styles = StyleSheet.create({
  Section: { gap: Spacing.Small },
  Note: { paddingHorizontal: Spacing.Small, fontSize: FontSize.Small },
  Row: { paddingBottom: Spacing.Medium },
  Buttons: { flexDirection: 'row', gap: Spacing.Small, paddingHorizontal: Spacing.Large },
  Button: { flexGrow: 1, flexBasis: 0 },
  Backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.55)' },
  SheetWrap: { flex: 1, justifyContent: 'flex-end' },
  Sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.Small,
    paddingHorizontal: Spacing.Large,
    gap: Spacing.Medium,
  },
  Grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3 },
});
