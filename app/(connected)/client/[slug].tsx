// One client, and what you can do to it from where you are standing.
//
// The action order is deliberate: Identify first, because the reason to have a
// phone rather than the desk is that you are AT the rack and need to know which
// box is which. Wake next, because a machine that is off is the other reason you
// walked over. Scripts last, behind their own confirmation.
//
// Controls are hidden or disabled per capability (see §8.4 of the plan): a
// mode-blocked control stays visible with a one-tap fix, because the operator
// can resolve that themselves; a permission-blocked one is absent entirely,
// because they cannot, and a dead control is noise.

import { useLocalSearchParams, Stack } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { DeriveClientStatus } from '@showtrak/server-sdk';

import { useCapabilities, useClient, useScripts } from '../../../src/state/hooks';
import { Act } from '../../../src/state/session';
import {
  Button,
  Card,
  EmptyState,
  Muted,
  ScrollScreen,
  SectionTitle,
} from '../../../src/ui/components';
import { StatusDot, StatusLabel, TypeLabel } from '../../../src/ui/status';
import { Colours, FontSize, Spacing } from '../../../src/ui/theme';

export default function ClientScreen() {
  const { slug: RawSlug } = useLocalSearchParams<{ slug: string }>();
  const Slug = decodeURIComponent(String(RawSlug || ''));
  const Client = useClient(Slug);
  const Scripts = useScripts();
  const Capabilities = useCapabilities();

  if (!Client) {
    return (
      <ScrollScreen>
        <EmptyState
          title="Not found"
          body={`No entity with the slug “${Slug}” is in this workspace any more.`}
        />
      </ScrollScreen>
    );
  }

  const Status = DeriveClientStatus(Client);
  const Label = (Client.Nickname || '').trim() || (Client.Hostname || '').trim() || Slug;
  // Only real ShowTrak clients run an agent, so only they can draw an identify
  // overlay or answer a script. Offering either on a monitor would be a control
  // that always fails.
  const IsRealClient = String(Client.Type) === 'client';

  return (
    <ScrollScreen>
      <Stack.Screen options={{ title: Label }} />

      <Card>
        <View style={Styles.Header}>
          <StatusDot status={Status} />
          <Text style={Styles.Title}>{Label}</Text>
        </View>
        <Muted>
          {TypeLabel[String(Client.Type)] || String(Client.Type)} · {StatusLabel[Status]}
        </Muted>
        {Client.Hostname ? <Detail label="Hostname" value={Client.Hostname} /> : null}
        {Client.OperatingSystem ? (
          <Detail label="Operating system" value={Client.OperatingSystem} />
        ) : null}
        {Client.VersionLabel ? <Detail label="Agent version" value={Client.VersionLabel} /> : null}
        <Detail label="Slug" value={Slug} />
      </Card>

      {IsRealClient && Capabilities.identify ? (
        <>
          <SectionTitle>Find this machine</SectionTitle>
          {Client.Identifying ? (
            <Button
              label="Stop identifying"
              onPress={() => Act((Controller) => Controller.stopIdentify(Slug))}
            />
          ) : (
            <Button
              label="Identify"
              tone="primary"
              onPress={() => Act((Controller) => Controller.identify(Slug))}
            />
          )}
          <Muted>Flashes a full-screen marker on the machine’s own display.</Muted>
        </>
      ) : null}

      {Capabilities.wol ? (
        <>
          <SectionTitle>Power</SectionTitle>
          <Button
            label="Wake on LAN"
            disabled={Status === 'ONLINE'}
            onPress={() => Act((Controller) => Controller.wolClient(Slug))}
          />
          {Status === 'ONLINE' ? <Muted>Already online.</Muted> : null}
        </>
      ) : null}

      {IsRealClient && Capabilities.scripts && Scripts.length > 0 ? (
        <>
          <SectionTitle>Scripts</SectionTitle>
          {Scripts.map((Script) => (
            <Button
              key={Script.ID}
              label={Script.Name || Script.ID}
              confirm={{
                title: Script.Name || Script.ID,
                message: `Run this on ${Label}?`,
                confirmLabel: 'Run',
              }}
              onPress={() => Act((Controller) => Controller.runScriptOnClient(Slug, Script.ID))}
            />
          ))}
        </>
      ) : null}

      {IsRealClient && !Capabilities.scripts ? (
        <Muted>
          Script execution is switched off for ShowTrak Remote on this server. It can be enabled
          under ShowTrak Remote Permissions in its Settings.
        </Muted>
      ) : null}
    </ScrollScreen>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View style={Styles.Detail}>
      <Text style={Styles.DetailLabel}>{label}</Text>
      <Text style={Styles.DetailValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const Styles = StyleSheet.create({
  Header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
  },
  Title: {
    flex: 1,
    color: Colours.Text,
    fontSize: FontSize.Heading,
    fontWeight: '800',
  },
  Detail: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.Medium,
  },
  DetailLabel: {
    color: Colours.TextMuted,
    fontSize: FontSize.Caption,
  },
  DetailValue: {
    flexShrink: 1,
    color: Colours.Text,
    fontSize: FontSize.Caption,
    fontWeight: '600',
  },
});
