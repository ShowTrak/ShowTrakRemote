// Workspace controls — the things that affect everyone, not one machine.
//
// Pushed from the workspace rather than given a tab, because that is what it is:
// somewhere you go, change something, and come back from. Mode, alerts, wake
// everything, save the show, and the group list.
//
// On iOS this is a real SwiftUI `Form`: grouped inset sections, a system Toggle,
// a segmented Picker. Not a stack of custom views styled to resemble one. A
// settings-shaped screen is exactly where an operator expects platform
// furniture, and hand-rolling it is where an app starts to feel like a website
// in a wrapper (PLAN.md §8.8 — native chrome, ShowTrak workspace).
//
// Android falls back to the shared components. Jetpack Compose equivalents exist
// in @expo/ui, but they are a different API with different affordances, and
// pretending one implementation covers both is how a screen ends up feeling
// wrong on both.
//
// One trap worth naming, because it cost an evening: a Section's `title` is a
// string but its `footer` is a ReactNode, and the two look interchangeable.
// Passing a bare string as `footer` reaches the React Native renderer and aborts
// the app with "Text strings must be rendered within a <Text> component" the
// moment the screen opens — so it has to be a SwiftUI Text, as below.
//
// Everything here changes something for whoever is at the desk as well, so
// everything confirms first and says who else is affected.
//
// Disconnecting is NOT here — it is the workspace's back button, because on a
// phone that is what back from the workspace means. Server shutdown is
// deliberately absent too: the control API exposes it and the SDK wraps it, but
// closing the show server from a phone in a pocket is a footgun with no matching
// use case — if it needs shutting down, someone is at it.

import { Alert, Platform, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import {
  Host,
  Form,
  Section,
  Button as NativeButton,
  Toggle,
  Picker,
  Text as NativeText,
  LabeledContent,
} from '@expo/ui/swift-ui';
import { pickerStyle, tag } from '@expo/ui/swift-ui/modifiers';

import { useAlertsEnabled, useMode, useSession } from '../../src/state/hooks';
import { Act } from '../../src/state/session';
import { Button, Card, Muted, ScrollScreen, SectionTitle } from '../../src/ui/components';
import { Colours, FontSize, Spacing } from '../../src/ui/theme';

const USE_SWIFT_UI = Platform.OS === 'ios';

export default function SettingsScreen() {
  return USE_SWIFT_UI ? <NativeSettingsScreen /> : <FallbackSettingsScreen />;
}

/** Ask before anything that changes the workspace for everyone. */
function Confirm(title: string, message: string, confirmLabel: string, run: () => void) {
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: confirmLabel, onPress: run },
  ]);
}

// --- iOS ---------------------------------------------------------------------

function NativeSettingsScreen() {
  const Mode = useMode();
  const AlertsEnabled = useAlertsEnabled();
  const { server, demo, stale } = useSession();

  return (
    // useViewportSizeMeasurement lets the SwiftUI Form fill the screen; without
    // it the host measures to its content and the form renders in a strip.
    <Host style={Styles.Host} useViewportSizeMeasurement seedColor={Colours.Accent}>
      <Form>
        <Section title="Connected to">
          {/* LabeledContent, not Button: these are facts. A tappable-looking row
              that does nothing is worse than a plain one. */}
          <LabeledContent label="Server">
            <NativeText>{server?.name || 'Unknown server'}</NativeText>
          </LabeledContent>
          <LabeledContent label={demo ? 'Mode' : 'Address'}>
            <NativeText>{demo ? 'Demo workspace' : `${server?.host}:${server?.port}`}</NativeText>
          </LabeledContent>
          {stale ? (
            <LabeledContent label="State">
              <NativeText>Showing last known</NativeText>
            </LabeledContent>
          ) : null}
        </Section>

        <Section
          title="Mode"
          footer={
            <NativeText>
              {Mode === 'SHOW'
                ? 'Nothing can be edited while in Show mode. This is the safe state during a performance.'
                : 'The workspace can be edited. Switch back to Show mode before the performance.'}
            </NativeText>
          }
        >
          {/* A segmented Picker rather than a button that toggles: the two modes
              are peers, and a segmented control shows which one you are in as
              well as what the other is. */}
          <Picker
            label="Server mode"
            modifiers={[pickerStyle('segmented')]}
            selection={Mode}
            onSelectionChange={(Next) => {
              if (Next === Mode) return;
              Confirm(
                Next === 'SHOW' ? 'Switch to Show mode?' : 'Switch to Edit mode?',
                'This changes the mode for everyone, including the desk.',
                'Switch',
                () => void Act((Controller) => Controller.toggleMode())
              );
            }}
          >
            <NativeText modifiers={[tag('SHOW')]}>Show</NativeText>
            <NativeText modifiers={[tag('EDIT')]}>Edit</NativeText>
          </Picker>
        </Section>

        <Section
          title="Alerts"
          footer={
            <NativeText>
              When off, alert rules still evaluate but their actions (sounds, emails, OSC) do not
              fire.
            </NativeText>
          }
        >
          <Toggle
            label="Alert actions"
            isOn={AlertsEnabled}
            onIsOnChange={(On) => {
              if (!On) {
                Confirm(
                  'Turn alert actions off?',
                  'Nobody will be notified of a fault until they are turned back on.',
                  'Turn off',
                  () => void Act((Controller) => Controller.alertsOff())
                );
                return;
              }
              void Act((Controller) => Controller.alertsOn());
            }}
          />
        </Section>

        <Section title="Workspace">
          <NativeButton
            systemImage="power"
            label="Wake everything"
            onPress={() =>
              Confirm(
                'Wake every client?',
                'Sends a wake packet to every machine in the workspace.',
                'Wake all',
                () => void Act((Controller) => Controller.wolAll())
              )
            }
          />
          <NativeButton
            systemImage="square.and.arrow.down"
            label="Save show"
            onPress={() =>
              Confirm(
                'Save the show file?',
                'Writes the current workspace to the show file on the server.',
                'Save',
                () => void Act((Controller) => Controller.saveShow())
              )
            }
          />
        </Section>

        <Section title="Organisation">
          <NativeButton
            systemImage="square.stack.3d.up"
            label="Groups and tags"
            onPress={() => router.push('/(connected)/groups')}
          />
        </Section>
      </Form>
    </Host>
  );
}

// --- Android -----------------------------------------------------------------

function FallbackSettingsScreen() {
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

      <SectionTitle>Organisation</SectionTitle>
      <View style={Styles.Actions}>
        <Button label="Groups and tags" onPress={() => router.push('/(connected)/groups')} />
      </View>
    </ScrollScreen>
  );
}

const Styles = StyleSheet.create({
  Host: {
    flex: 1,
  },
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
