// Show: the controls that affect everyone, not one machine. Mode, alerts, wake
// everything, save the show, the group list, and leaving the server.
//
// Everything here changes something for whoever is at the desk as well, so
// everything confirms first and says who else is affected.
//
// Server shutdown is deliberately absent: the control API exposes it and the
// SDK wraps it, but closing the show server from a phone in a pocket is a
// footgun with no matching use case — if it needs shutting down, someone is at
// it.

import { useState } from 'react';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { useAlertsEnabled, useCapabilities, useMode, useSession } from '../../../src/state/hooks';
import { Act } from '../../../src/state/session';
import {
  Button,
  Card,
  Confirm,
  IconDisc,
  ListCard,
  ListRow,
  Muted,
  RunReported,
  ScrollScreen,
  SectionTitle,
  Segmented,
  Toggle,
} from '../../../src/ui/components';
import { CreateUnassignedSheet } from '../../../src/features/adoption';
import { InfoRow } from '../../../src/ui/detail';
import { ConfirmDisconnect } from '../../../src/ui/navigation';
import { FontSize, Spacing, useTheme } from '../../../src/ui/theme';

const MODES = [
  { value: 'SHOW', label: 'Show' },
  { value: 'EDIT', label: 'Edit' },
] as const;

export default function ShowScreen() {
  const T = useTheme();
  const Mode = useMode();
  const AlertsEnabled = useAlertsEnabled();
  const Capabilities = useCapabilities();
  const { server, demo, stale } = useSession();
  const [AddingSlots, SetAddingSlots] = useState(false);

  const SetMode = (Next: 'SHOW' | 'EDIT') => {
    if (Next === Mode) return;
    Confirm(
      {
        title: Next === 'SHOW' ? 'Switch to Show mode?' : 'Switch to Edit mode?',
        message: 'This changes the mode for everyone, including the desk.',
        confirmLabel: 'Switch',
      },
      () => void RunReported(() => Act((Controller) => Controller.toggleMode()))
    );
  };

  const SetAlerts = (On: boolean) => {
    if (On) {
      void RunReported(() => Act((Controller) => Controller.alertsOn()));
      return;
    }
    Confirm(
      {
        title: 'Turn alert actions off?',
        message: 'Nobody will be notified of a fault until they are turned back on.',
        confirmLabel: 'Turn off',
      },
      () => void RunReported(() => Act((Controller) => Controller.alertsOff())),
      true
    );
  };

  return (
    <ScrollScreen underTabHeader>
      <SectionTitle>Connected to</SectionTitle>
      <ListCard>
        <InfoRow label="Server" value={server?.name || 'Unknown server'} />
        <InfoRow
          label={demo ? 'Workspace' : 'Address'}
          value={demo ? 'Demo workspace, no server behind it' : `${server?.host}:${server?.port}`}
          last={!stale}
        />
        {stale ? <InfoRow label="State" value="Not connected, showing last known" last /> : null}
      </ListCard>

      <SectionTitle>Mode</SectionTitle>
      <Card>
        {/* A segmented control rather than a button that toggles: the two modes
            are peers, and it shows which one you are in as well as the other. */}
        <Segmented options={MODES} value={Mode} onChange={SetMode} colours={T.Mode} />
        <Muted>
          {Mode === 'SHOW'
            ? 'Nothing can be edited while in Show mode. This is the safe state during a performance.'
            : 'The workspace can be edited. Switch back to Show mode before the performance.'}
        </Muted>
      </Card>

      <SectionTitle>Alerts</SectionTitle>
      <ListCard>
        <ListRow
          title="Alert actions"
          subtitle={AlertsEnabled ? 'On' : 'Off: nobody is being notified'}
          left={
            <IconDisc
              name={AlertsEnabled ? 'bell-ring-outline' : 'bell-off-outline'}
              colour={AlertsEnabled ? T.Accent : T.Status.DEGRADED}
            />
          }
          right={
            <Toggle
              value={AlertsEnabled}
              onValueChange={SetAlerts}
              trackColor={{ true: T.Accent, false: T.Track }}
              accessibilityLabel="Alert actions"
            />
          }
        />
        <ListRow
          title="Alert rules"
          subtitle="What sets alerts off, and who hears"
          left={<IconDisc name="bell-cog-outline" colour={T.Accent} />}
          onPress={() => router.push('/alert-rules')}
          last
        />
      </ListCard>
      <Muted style={Styles.Footer}>
        When off, alert rules still evaluate but their actions (sounds, emails, OSC) do not fire.
      </Muted>

      <SectionTitle>Workspace</SectionTitle>
      <ListCard>
        {Capabilities.wol ? (
          <ListRow
            title="Wake everything"
            subtitle="Send a wake packet to every machine"
            left={<IconDisc name="power" colour={T.Status.ONLINE} />}
            onPress={() =>
              Confirm(
                {
                  title: 'Wake every client?',
                  message: 'Sends a wake packet to every machine in the workspace.',
                  confirmLabel: 'Wake all',
                },
                () => void RunReported(() => Act((Controller) => Controller.wolAll()))
              )
            }
            chevron={false}
          />
        ) : null}
        <ListRow
          title="Save show"
          subtitle="Write the workspace to the show file"
          left={<IconDisc name="content-save-outline" colour={T.Info} />}
          onPress={() =>
            Confirm(
              {
                title: 'Save the show file?',
                message: 'Writes the current workspace to the show file on the server.',
                confirmLabel: 'Save',
              },
              () => void RunReported(() => Act((Controller) => Controller.saveShow()))
            )
          }
          chevron={false}
        />
        {/* Reserving empty slots is an edit, so it is offered only when this
            device may make one. The server may still have it switched off. */}
        {Capabilities.clientManagement && !demo ? (
          <ListRow
            title="Add unassigned clients"
            subtitle="Reserve named slots for machines not on the network yet"
            left={<IconDisc name="monitor-dashboard" colour={T.Status.IDLE} />}
            onPress={() => SetAddingSlots(true)}
          />
        ) : null}
        {/* Monitors, dummy clients and FreeKiosk terminals are added the same
            way and under the same permission, so they sit together. */}
        {Capabilities.monitoringManagement && !demo ? (
          <>
            <ListRow
              title="Add monitor"
              subtitle="Watch a device that runs no ShowTrak client"
              left={<IconDisc name="pulse" colour={T.Info} />}
              onPress={() => router.push('/monitor/edit')}
            />
            <ListRow
              title="Add dummy client"
              subtitle="A placeholder kept alive by heartbeats over OSC or HTTP"
              left={<IconDisc name="heart-pulse" colour={T.Info} />}
              onPress={() => router.push('/dummy/edit')}
            />
            <ListRow
              title="Add FreeKiosk terminal"
              subtitle="An Android tablet running FreeKiosk"
              left={<IconDisc name="tablet" colour={T.Info} />}
              onPress={() => router.push('/kiosk/edit')}
            />
          </>
        ) : null}
        <ListRow
          title="Groups and tags"
          subtitle="How the rig is organised"
          left={<IconDisc name="layers-outline" colour={T.Accent} />}
          onPress={() => router.push('/groups')}
          last
        />
      </ListCard>

      <CreateUnassignedSheet visible={AddingSlots} onClose={() => SetAddingSlots(false)} />

      <View style={Styles.Leave}>
        <Button label="Disconnect" icon="logout" tone="danger" onPress={ConfirmDisconnect} />
        <Text style={[Styles.LeaveNote, { color: T.TextMuted }]}>
          This device stays paired, so reconnecting needs no PIN.
        </Text>
      </View>
    </ScrollScreen>
  );
}

const Styles = StyleSheet.create({
  Footer: {
    paddingHorizontal: Spacing.Small,
    marginTop: -Spacing.Tight,
  },
  Leave: {
    marginTop: Spacing.Large,
    gap: Spacing.Small,
  },
  LeaveNote: {
    fontSize: FontSize.Small,
    textAlign: 'center',
  },
});
