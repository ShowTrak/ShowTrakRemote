// Show controls — the things that affect the whole workspace.
//
// Everything on this screen changes something for everyone, including whoever is
// at the desk. So everything on it confirms first, and the confirmations say who
// else is affected rather than just asking "are you sure".
//
// Server shutdown is deliberately absent. `ControlService` exposes it and the SDK
// wraps it, but closing the show server from a phone in a pocket is a footgun
// with no matching use case — if it needs shutting down, someone is at it.

import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { useAlertsEnabled, useMode, useSession } from '../../src/state/hooks';
import { Act, Session } from '../../src/state/session';
import { Button, Card, Muted, ScrollScreen, SectionTitle } from '../../src/ui/components';
import { Colours, FontSize, Spacing } from '../../src/ui/theme';

export default function ShowScreen() {
  const Mode = useMode();
  const AlertsEnabled = useAlertsEnabled();
  const { server, demo, stale } = useSession();

  return (
    <ScrollScreen>
      <SectionTitle>Connected to</SectionTitle>
      <Card>
        <Text style={Styles.ServerName}>{server?.name || 'Unknown server'}</Text>
        <Muted>
          {demo ? 'Demo workspace — no server behind it' : `${server?.host}:${server?.port}`}
        </Muted>
        {stale ? <Text style={Styles.Warning}>Showing last known state.</Text> : null}
      </Card>

      <SectionTitle>Mode</SectionTitle>
      <Card>
        <Text style={Styles.ModeText}>
          The server is in <Text style={Styles.ModeStrong}>{Mode}</Text> mode.
        </Text>
        <Muted>
          {Mode === 'SHOW'
            ? 'Nothing can be edited while in Show mode. This is the safe state during a performance.'
            : 'The workspace can be edited. Switch back to Show mode before the performance.'}
        </Muted>
        <Button
          label={Mode === 'SHOW' ? 'Switch to Edit mode' : 'Switch to Show mode'}
          tone={Mode === 'SHOW' ? 'default' : 'primary'}
          confirm={{
            title: Mode === 'SHOW' ? 'Switch to Edit mode?' : 'Switch to Show mode?',
            message: 'This changes the mode for everyone, including the desk.',
            confirmLabel: 'Switch',
          }}
          onPress={() => Act((Controller) => Controller.toggleMode())}
        />
      </Card>

      <SectionTitle>Alerts</SectionTitle>
      <Card>
        <Text style={Styles.ModeText}>
          Alert actions are <Text style={Styles.ModeStrong}>{AlertsEnabled ? 'on' : 'off'}</Text>.
        </Text>
        <Muted>
          When off, alert rules still evaluate but their actions (sounds, emails, OSC) do not fire.
        </Muted>
        <Button
          label={AlertsEnabled ? 'Turn alert actions off' : 'Turn alert actions on'}
          confirm={
            AlertsEnabled
              ? {
                  title: 'Turn alert actions off?',
                  message: 'Nobody will be notified of a fault until they are turned back on.',
                  confirmLabel: 'Turn off',
                }
              : undefined
          }
          onPress={() =>
            Act((Controller) => (AlertsEnabled ? Controller.alertsOff() : Controller.alertsOn()))
          }
        />
      </Card>

      <SectionTitle>Workspace</SectionTitle>
      <Card>
        <Button
          label="Wake everything"
          confirm={{
            title: 'Wake every client?',
            message: 'Sends a wake packet to every machine in the workspace.',
            confirmLabel: 'Wake all',
          }}
          onPress={() => Act((Controller) => Controller.wolAll())}
        />
        <Button
          label="Save show"
          confirm={{
            title: 'Save the show file?',
            message: 'Writes the current workspace to the show file on the server.',
            confirmLabel: 'Save',
          }}
          onPress={() => Act((Controller) => Controller.saveShow())}
        />
      </Card>

      <SectionTitle>Session</SectionTitle>
      <View style={Styles.Actions}>
        <Button
          label="Disconnect"
          tone="danger"
          confirm={{
            title: 'Disconnect?',
            message:
              'This device stays paired — you can reconnect from the server list without the PIN.',
            confirmLabel: 'Disconnect',
          }}
          onPress={() => {
            Session.disconnect();
            router.replace('/');
          }}
        />
      </View>
    </ScrollScreen>
  );
}

const Styles = StyleSheet.create({
  ServerName: {
    color: Colours.Text,
    fontSize: FontSize.Title,
    fontWeight: '700',
  },
  Warning: {
    color: Colours.Edit,
    fontSize: FontSize.Caption,
    fontWeight: '700',
  },
  ModeText: {
    color: Colours.Text,
    fontSize: FontSize.Body,
  },
  ModeStrong: {
    fontWeight: '800',
  },
  Actions: {
    gap: Spacing.Small,
  },
});
