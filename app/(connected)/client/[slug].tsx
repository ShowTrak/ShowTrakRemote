// One client, in full — the desktop's Client Info panel.
//
// The desktop opens a read-only panel showing the status timeline, every field
// it holds about the machine, its live vitals, and a timeline per watched
// application, USB device and display. This is that panel, on a phone.
//
// A screen rather than a sheet: there is more here than a sheet can hold, and
// the operator who has navigated to it has usually already decided something is
// wrong and wants to read.
//
// All of it comes from `rpc` reads, which are allowed for any authenticated
// session — no EDIT mode, no permission. So this works even on a device that may
// not change a single thing, which is the common case during a show.
//
// The actions still come first. The reason to have a phone rather than the desk
// is that you are AT the rack: identify, wake, run a script. Reading comes
// second, and scrolls. Controls are hidden or disabled per capability (plan
// §8.4): a mode-blocked control stays visible with a one-tap fix, because the
// operator can resolve that themselves; a permission-blocked one is absent,
// because they cannot, and a dead control is noise.

import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect, useLocalSearchParams, Stack } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import {
  DeriveClientStatus,
  type ClientDetail,
  type HistorySample,
  type NamedHistorySeries,
} from '@showtrak/server-sdk';

import { useCapabilities, useClient, useScripts } from '../../../src/state/hooks';
import { Act, Session } from '../../../src/state/session';
import {
  Button,
  Card,
  EmptyState,
  Muted,
  ScrollScreen,
  SectionTitle,
} from '../../../src/ui/components';
import { NamedTimeline, StatusTimeline } from '../../../src/ui/history';
import { StatusDot, StatusLabel, TypeLabel } from '../../../src/ui/status';
import { Colours, FontSize, Spacing } from '../../../src/ui/theme';

/** Everything the detail reads, fetched together so the screen fills at once. */
interface Detail {
  record: ClientDetail | null;
  history: HistorySample[];
  applications: NamedHistorySeries[];
  usb: NamedHistorySeries[];
  displays: NamedHistorySeries[];
}

const EMPTY: Detail = { record: null, history: [], applications: [], usb: [], displays: [] };

/** How often to re-read while the client is up. */
const REFRESH_MS = 15_000;

export default function ClientScreen() {
  const { slug: RawSlug } = useLocalSearchParams<{ slug: string }>();
  const Slug = decodeURIComponent(String(RawSlug || ''));
  // The live cache drives status and the action buttons, so those stay current
  // from server pushes without this screen polling for them.
  const Client = useClient(Slug);
  const Scripts = useScripts();
  const Capabilities = useCapabilities();

  const [Loaded, SetLoaded] = useState<Detail>(EMPTY);
  const [Loading, SetLoading] = useState(true);

  const Uuid = Client?.UUID;

  const Load = useCallback(async () => {
    const Controller = Session.getController();
    // Demo mode has no detail reader, and neither does a dropped session. Both
    // land here rather than throwing at a caller mid-render.
    if (!Controller?.getClientHistory || !Uuid) {
      SetLoaded(EMPTY);
      SetLoading(false);
      return;
    }
    SetLoading(true);
    // Together rather than in sequence: five round trips one after another over
    // venue Wi-Fi is a visibly staggered screen.
    const [Record, History, Applications, Usb, Displays] = await Promise.all([
      Controller.getClientDetail?.(Uuid),
      Controller.getClientHistory?.(Uuid),
      Controller.getClientApplicationHistory?.(Uuid),
      Controller.getClientUsbHistory?.(Uuid),
      Controller.getClientDisplayHistory?.(Uuid),
    ]);
    SetLoaded({
      record: Record?.ok ? (Record.result ?? null) : null,
      history: History?.ok ? (History.result ?? []) : [],
      applications: Applications?.ok ? (Applications.result ?? []) : [],
      usb: Usb?.ok ? (Usb.result ?? []) : [],
      displays: Displays?.ok ? (Displays.result ?? []) : [],
    });
    SetLoading(false);
  }, [Uuid]);

  // Re-read on focus rather than only on mount: coming back from running a
  // script should show what it did, not what was true before it ran.
  useFocusEffect(
    useCallback(() => {
      void Load();
    }, [Load])
  );

  // History only grows while the client is up, so the timer only runs then. A
  // screen left open on an offline machine costs nothing.
  useEffect(() => {
    if (!Client?.Online) return;
    const Timer = setInterval(() => void Load(), REFRESH_MS);
    return () => clearInterval(Timer);
  }, [Client?.Online, Load]);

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
  const Record = Loaded.record;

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
        {Client.Degraded && (Client.DegradedWarnings || []).length ? (
          <View style={Styles.Warnings}>
            {(Client.DegradedWarnings || []).map((Warning) => (
              <Text key={Warning} style={Styles.Warning}>
                {Warning}
              </Text>
            ))}
          </View>
        ) : null}
      </Card>

      {/* The desktop leads with this, and so does this: a status colour says
          what is true now, the timeline says whether it has been true all
          evening — which is the question a flapping machine raises. */}
      <SectionTitle>Recent status</SectionTitle>
      <Card>
        {Loading && !Loaded.history.length ? (
          <ActivityIndicator color={Colours.Accent} />
        ) : (
          <StatusTimeline samples={Loaded.history} />
        )}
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

      <SectionTitle>Details</SectionTitle>
      <Card>
        <DetailRow label="Hostname" value={Client.Hostname} />
        <DetailRow label="IP address" value={Client.IP} />
        <DetailRow label="MAC address" value={AsText(Record?.MacAddress)} />
        <DetailRow label="Operating system" value={Client.OperatingSystem} />
        <DetailRow label="Agent version" value={Client.VersionLabel} />
        <DetailRow label="Slug" value={Slug} />
        <DetailRow label="Client ID" value={Client.UUID} />
        <DetailRow label="Last seen" value={When(Client.LastSeen)} />
      </Card>

      {Client.Vitals ? (
        <>
          <SectionTitle>Usage</SectionTitle>
          <Card>
            <DetailRow
              label="CPU"
              value={`${Math.round(Client.Vitals.CPU?.UsagePercentage ?? 0)}%`}
            />
            <DetailRow
              label="Memory"
              value={`${Number(Client.Vitals.Ram?.UsagePercentage ?? 0).toFixed(0)}% of ${Gigabytes(
                Client.Vitals.Ram?.Total
              )}`}
            />
            <DetailRow label="Uptime" value={Client.Vitals.Uptime?.Formatted} />
          </Card>
        </>
      ) : null}

      <SeriesSection title="Applications" series={Loaded.applications} />
      <SeriesSection title="USB devices" series={Loaded.usb} />
      <SeriesSection title="Displays" series={Loaded.displays} />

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

/**
 * A group of named timelines.
 *
 * Absent rather than empty when there is nothing to show — three headings over
 * "none recorded" on every monitoring target is noise on a screen that is
 * already long.
 */
function SeriesSection({ title, series }: { title: string; series: NamedHistorySeries[] }) {
  if (!series.length) return null;
  return (
    <>
      <SectionTitle>{title}</SectionTitle>
      <Card>
        {series.map((Series) => (
          <NamedTimeline
            key={Series.Key}
            name={Series.Name || Series.Key}
            samples={Series.samples}
          />
        ))}
      </Card>
    </>
  );
}

function DetailRow({ label, value }: { label: string; value?: string | null }) {
  // Omitted rather than shown blank: a row reading "MAC address —" on a
  // monitoring target that never had one is a question, not information.
  if (!value) return null;
  return (
    <View style={Styles.Detail}>
      <Text style={Styles.DetailLabel}>{label}</Text>
      <Text style={Styles.DetailValue} numberOfLines={1} selectable>
        {value}
      </Text>
    </View>
  );
}

function AsText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

function When(at?: number | null): string | null {
  if (!at) return null;
  try {
    return new Date(at).toLocaleString();
  } catch {
    return null;
  }
}

function Gigabytes(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes)) return 'unknown';
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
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
  Warnings: {
    gap: 2,
  },
  Warning: {
    color: Colours.Warning,
    fontSize: FontSize.Caption,
    fontWeight: '600',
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
