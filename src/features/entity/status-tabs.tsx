// The Status tab, for every kind of entity: the past hour, and what is true now.
//
// The entity's own timeline comes first, then one for everything it watches -
// a client's monitored checks, applications, devices, displays, endpoints,
// interfaces and volumes; a monitor's checks; a terminal's armed readings -
// as the desktop stacks them. A status says what is true now; the timeline
// says whether it has been true all evening, which is the question a flapping
// machine raises.

import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  SeriesId,
  type ClientHistorySeries,
  type ClientView,
  type ClientVitalsHistory,
  type DummyClientView,
  type FreeKioskMetricCatalog,
  type FreeKioskMetricSeries,
  type FreeKioskTerminalView,
  type HistorySample,
  type MonitoringMethodView,
  type MonitoringTargetView,
} from '@showtrak/server-sdk';

import {
  AlarmCheck,
  ArmedKioskMetrics,
  CheckLiveState,
  CheckTitle,
  ClientStatusText,
  CollectorStateOf,
  DescribeExpected,
  DisplayLiveState,
  DisplayTitle,
  FormatDuration,
  FormatMetricValue,
  LiveStatusText,
  ResourceAlarmText,
  StorageTitle,
  StorageUsage,
  TargetLiveStatus,
  TelemetryLiveState,
  UptimeSeconds,
  UsbLiveState,
  UsbTitle,
  type LiveStatus,
  type SystemCheckKey,
} from '../../lib/entity-format';
import { BlockedStatusWord } from '../../lib/client-connection';
import {
  BuildMetricBuckets,
  BuildStatusBlocks,
  ExpandMetricSamples,
  LiveState,
  MergeBlocks,
  MetricSamplesAsStatus,
  type BlockState,
  type StatusBlock,
} from '../../lib/timeline';
import { Card, EmptyState } from '../../ui/components';
import { StatusTimeline, TimelineLegend } from '../../ui/timeline';
import { FontSize, Spacing, Tint, useTheme } from '../../ui/theme';
import { LiveMeters } from './live-meters';
import { MetricBars } from './parts';

/** One section: a heading with the live state, and its strip or chart beneath. */
function Section({
  title,
  sub,
  badge,
  status,
  children,
}: {
  title: string;
  sub?: string | null;
  badge?: string | null;
  status: LiveStatus;
  children: ReactNode;
}) {
  const T = useTheme();
  const Colour = T.Status[status.state];
  return (
    <Card style={Styles.Section}>
      <View style={Styles.Heading}>
        <View style={[Styles.Dot, { backgroundColor: Colour }]} />
        <View style={Styles.HeadingText}>
          <Text style={[Styles.Title, { color: T.Text }]} numberOfLines={1}>
            {title}
          </Text>
          {sub ? (
            <Text style={[Styles.Sub, { color: T.TextMuted }]} numberOfLines={1}>
              {sub}
            </Text>
          ) : null}
        </View>
        {badge ? (
          <Text
            style={[Styles.Badge, { color: T.TextMuted, backgroundColor: Tint(T.TextMuted, 0.15) }]}
          >
            {badge}
          </Text>
        ) : null}
      </View>
      <Text style={[Styles.State, { color: Colour }]} numberOfLines={3}>
        {status.text}
      </Text>
      {children}
    </Card>
  );
}

function Legend() {
  return (
    <View style={Styles.Legend}>
      <TimelineLegend />
    </View>
  );
}

function Strip({ samples }: { samples: readonly HistorySample[] }) {
  return <StatusTimeline blocks={BuildStatusBlocks(samples)} />;
}

function Find(series: ClientHistorySeries[], id: string): HistorySample[] {
  return series.find((Entry) => SeriesId(Entry) === id)?.samples || [];
}

// --- Client ------------------------------------------------------------------

export interface ClientHistories {
  history: HistorySample[];
  applications: ClientHistorySeries[];
  usb: ClientHistorySeries[];
  displays: ClientHistorySeries[];
  audio: ClientHistorySeries[];
  network: ClientHistorySeries[];
  storage: ClientHistorySeries[];
  systemChecks: ClientHistorySeries[];
  vitals: ClientVitalsHistory | null;
}

const CHECK_TITLE: Record<SystemCheckKey, string> = {
  cpu: 'CPU',
  ram: 'Memory',
  uptime: 'Uptime',
  power: 'Power',
  thermal: 'Thermal',
};

function SystemCheckStatus(client: ClientView, key: SystemCheckKey): LiveStatus {
  if (!client.Online) return { state: 'IDLE', text: 'Offline' };
  if (key === 'power' || key === 'thermal') {
    const Snapshot = key === 'power' ? client.PowerStatus : client.Temperatures;
    const State = CollectorStateOf(client, Snapshot, [3, 22, 0]);
    if (State !== 'ok') {
      const Noun = key === 'power' ? 'Power' : 'Temperatures';
      return {
        state: 'IDLE',
        text:
          State === 'outdated'
            ? `${Noun} Unsupported`
            : State === 'waiting'
              ? `Waiting for ${Noun}`
              : State === 'unsupported'
                ? `${Noun} Not Available`
                : `${Noun} Warning`,
      };
    }
  }
  const Alarm = (client.ResourceAlarms || []).find((Entry) => AlarmCheck(Entry.Key) === key);
  if (Alarm) {
    const Text = ResourceAlarmText(Alarm)
      .replace(/\s\([^)]*\)/, '')
      .replace(/\sfor\s.*$/, '');
    return { state: 'DEGRADED', text: Text };
  }
  if (key === 'cpu' && client.Vitals?.CPU) {
    return { state: 'ONLINE', text: `${client.Vitals.CPU.UsagePercentage.toFixed(0)}% used` };
  }
  if (key === 'ram' && client.Vitals?.Ram) {
    return {
      state: 'ONLINE',
      text: `${Number(client.Vitals.Ram.UsagePercentage).toFixed(0)}% used`,
    };
  }
  if (key === 'uptime') {
    const Seconds = UptimeSeconds(client);
    if (Seconds != null) return { state: 'ONLINE', text: FormatDuration(Seconds) };
  }
  return { state: 'ONLINE', text: 'Healthy' };
}

export function ClientStatusTab({ client, data }: { client: ClientView; data: ClientHistories }) {
  const Online = !!client.Online;
  const Checks = client.SystemChecks;
  const CheckKeys = (['cpu', 'ram', 'uptime', 'power', 'thermal'] as SystemCheckKey[]).filter(
    (Key) => Checks?.[(Key.charAt(0).toUpperCase() + Key.slice(1)) as 'Cpu'] != null
  );
  const Apps = (client.RunningApplications?.Items || []).filter((Item) => Item.IsCritical);
  const AppsOk = String(client.RunningApplications?.Status?.State || '').toLowerCase() === 'ok';
  const Usb = client.USBDeviceList || [];
  const UsbBySerial = Usb.filter((Device) => Device.IsCritical && Device.SerialNumber?.trim());
  const NameKeys = [
    ...new Set(
      Usb.filter((Device) => Device.IsCriticalByName && Device.NameKey).map((Device) =>
        String(Device.NameKey).toLowerCase()
      )
    ),
  ];
  const Displays = (client.DisplayList || []).filter((Display) => Display.IsCritical);
  const Endpoints = (client.AudioDevices?.Endpoints || []).filter((Entry) => Entry.IsCritical);
  const Interfaces = (client.NetworkStatus?.Interfaces || []).filter((Entry) => Entry.IsCritical);
  const Volumes = (client.StorageStatus?.Volumes || []).filter((Entry) => Entry.IsCritical);

  const ClientState: LiveStatus = {
    state: LiveState(client),
    text: ClientStatusText(client, BlockedStatusWord(client)),
  };

  return (
    <>
      <Legend />
      <Section
        title={client.Nickname || client.Hostname || 'Client'}
        sub={client.IP || ''}
        status={ClientState}
      >
        <Strip samples={data.history} />
      </Section>

      {CheckKeys.map((Key) => {
        const Status = SystemCheckStatus(client, Key);
        const Limit =
          Key === 'cpu' ? Checks?.Cpu?.MaxPercent : Key === 'ram' ? Checks?.Ram?.MaxPercent : null;
        return (
          <Section key={Key} title={CHECK_TITLE[Key]} sub="Monitored System Check" status={Status}>
            {Key === 'cpu' || Key === 'ram' ? (
              <MetricBars
                buckets={BuildMetricBuckets(data.vitals?.[Key === 'cpu' ? 'Cpu' : 'Ram'] || [])}
                limit={Limit ?? null}
              />
            ) : (
              <Strip samples={Find(data.systemChecks, Key)} />
            )}
          </Section>
        );
      })}

      {Apps.map((App) => {
        const Status: LiveStatus =
          Online && AppsOk
            ? App.IsRunning !== false
              ? { state: 'ONLINE', text: 'Running' }
              : { state: 'OFFLINE', text: 'Not Running' }
            : { state: 'IDLE', text: 'Idle' };
        return (
          <Section
            key={`app:${App.Key || App.Name}`}
            title={App.Name}
            sub="Monitored Application"
            status={Status}
          >
            <Strip samples={Find(data.applications, String(App.Key || App.Name))} />
          </Section>
        );
      })}

      {UsbBySerial.map((Device) => (
        <Section
          key={`usb:${Device.SerialNumber}`}
          title={UsbTitle(Device).trim() || 'USB Device'}
          sub="Monitored USB Device"
          status={UsbLiveState([Device], Online)}
        >
          <Strip samples={Find(data.usb, String(Device.SerialNumber))} />
        </Section>
      ))}

      {NameKeys.map((Key) => {
        const Group = Usb.filter((Device) => String(Device.NameKey || '').toLowerCase() === Key);
        return (
          <Section
            key={`usbname:${Key}`}
            title={Group[0] ? UsbTitle(Group[0]) : 'USB Device'}
            sub="Monitored USB Device"
            status={UsbLiveState(Group, Online)}
          >
            <Strip samples={Find(data.usb, `usbname:${Key}`)} />
          </Section>
        );
      })}

      {Displays.map((Display) => {
        const Id = String(Display.Critical?.DisplayID || Display.DisplayID);
        return (
          <Section
            key={`display:${Id}`}
            title={Display.Label?.trim() || DisplayTitle(Display)}
            sub="Monitored Display"
            status={DisplayLiveState(Display, Online)}
          >
            <Strip samples={Find(data.displays, Id)} />
          </Section>
        );
      })}

      {Endpoints.map((Endpoint) => (
        <Section
          key={`audio:${Endpoint.EndpointID}`}
          title={Endpoint.Name || 'Audio Device'}
          sub={Endpoint.Direction === 'input' ? 'Monitored Audio Input' : 'Monitored Audio Output'}
          status={TelemetryLiveState(Endpoint, Online, {
            missing: 'Missing',
            unreported: 'Not Reported',
            healthy: 'Connected',
          })}
        >
          <Strip samples={Find(data.audio, Endpoint.EndpointID)} />
        </Section>
      ))}

      {Interfaces.map((Item) => (
        <Section
          key={`net:${Item.Name}`}
          title={Item.Name}
          sub="Monitored Network Interface"
          status={TelemetryLiveState(Item, Online, {
            missing: 'Missing',
            unreported: 'Not Connected',
            healthy: 'Connected',
          })}
        >
          <Strip samples={Find(data.network, Item.Name)} />
        </Section>
      ))}

      {Volumes.map((Volume) => (
        <Section
          key={`vol:${Volume.MountPoint}`}
          title={StorageTitle(Volume)}
          sub="Monitored Volume"
          status={TelemetryLiveState(Volume, Online, {
            missing: 'Not Mounted',
            unreported: 'Not Reported',
            healthy: StorageUsage(Volume)?.text || 'Mounted',
          })}
        >
          <Strip samples={Find(data.storage, Volume.MountPoint)} />
        </Section>
      ))}
    </>
  );
}

// --- Monitoring target ------------------------------------------------------

export interface TargetData {
  target: MonitoringTargetView;
  methods: MonitoringMethodView[];
  histories: Record<number, HistorySample[]>;
}

export function TargetStatusTab({ data }: { data: TargetData }) {
  const { target, methods, histories } = data;
  const ById = new Map(methods.map((Method) => [Method.ID, Method]));
  const Blocks: StatusBlock[][] = target.Checks.map((Check) =>
    BuildStatusBlocks(histories[Check.CheckID] || [])
  );
  return (
    <>
      <Legend />
      <Section
        title="Overall Status"
        sub={`${target.Checks.length} ${target.Checks.length === 1 ? 'check' : 'checks'}`}
        status={TargetLiveStatus(target)}
      >
        <StatusTimeline blocks={MergeBlocks(Blocks)} />
      </Section>
      {!target.Checks.length ? (
        <EmptyState icon="playlist-remove" title="This target has no checks yet." />
      ) : null}
      {target.Checks.map((Check, Index) => {
        const State = CheckLiveState(Check);
        return (
          <Section
            key={Check.CheckID}
            title={CheckTitle(Check, ById.get(Check.Method))}
            sub={Check.Address}
            badge={Check.Method.toUpperCase()}
            status={{
              state: State,
              text: LiveStatusText(State, Check.LastLatencyMs, Check.LastError),
            }}
          >
            <StatusTimeline blocks={Blocks[Index] || []} />
            {/* The check's live audio meters, when its type streams them. */}
            <LiveMeters checkId={Check.CheckID} />
          </Section>
        );
      })}
    </>
  );
}

// --- Dummy ---------------------------------------------------------------------

export function DummyStatusTab({
  dummy,
  history,
}: {
  dummy: DummyClientView;
  history: HistorySample[];
}) {
  const Valid: BlockState[] = ['IDLE', 'ONLINE', 'DEGRADED', 'OFFLINE'];
  const State: BlockState = Valid.includes(dummy.State)
    ? dummy.State
    : dummy.Online
      ? dummy.Degraded
        ? 'DEGRADED'
        : 'ONLINE'
      : 'OFFLINE';
  return (
    <>
      <Legend />
      <Section
        title={dummy.Nickname || dummy.DummyID || 'Dummy Client'}
        sub={dummy.IP || ''}
        status={{ state: State, text: LiveStatusText(State) }}
      >
        <Strip samples={history} />
      </Section>
    </>
  );
}

// --- FreeKiosk -----------------------------------------------------------------

export interface KioskData {
  terminal: FreeKioskTerminalView;
  catalog: FreeKioskMetricCatalog | null;
  history: FreeKioskMetricSeries[];
}

export function KioskSamples(history: FreeKioskMetricSeries[], key: string) {
  return ExpandMetricSamples(history.find((Series) => Series.MetricKey === key)?.Samples || []);
}

export function KioskStatusTab({ data }: { data: KioskData }) {
  const { terminal, catalog, history } = data;
  const Armed = catalog ? ArmedKioskMetrics(terminal, catalog) : [];
  const Poll = MetricSamplesAsStatus(KioskSamples(history, 'poll_latencyMs'));
  return (
    <>
      <Legend />
      <Section
        title={terminal.Nickname || terminal.Address || 'FreeKiosk Terminal'}
        sub={`${terminal.Address}:${terminal.Port}`}
        badge="FreeKiosk"
        status={{
          state: terminal.State,
          text: LiveStatusText(terminal.State, terminal.LastLatencyMs, terminal.LastError),
        }}
      >
        <Strip samples={Poll as HistorySample[]} />
      </Section>
      {!Armed.length ? (
        <EmptyState
          icon="tablet-dashboard"
          title="No readings are being monitored"
          body="Tick a reading on this terminal's Content, Screen, Battery, Network or Misc tab at the desk to monitor it and see its history here."
        />
      ) : null}
      {Armed.map((Metric) => {
        const Alarm = terminal.Alarms.find((Entry) => Entry.Key === Metric.Key);
        const Value = FormatMetricValue(Metric, terminal.Metrics[Metric.Key]);
        const Status: LiveStatus = !terminal.Online
          ? { state: 'IDLE', text: 'Idle' }
          : Alarm
            ? { state: 'DEGRADED', text: `${Value} · ${DescribeExpected(terminal, Metric)}` }
            : { state: 'ONLINE', text: Value };
        const Samples = KioskSamples(history, Metric.Key);
        return (
          <Section key={Metric.Key} title={Metric.Label} sub={Metric.Section} status={Status}>
            {Metric.Chart === 'line' ? (
              <MetricBars
                buckets={BuildMetricBuckets(Samples)}
                min={Metric.Min ?? Math.min(0, ...Samples.map((Sample) => Sample.n ?? 0))}
                max={Metric.Max ?? Math.max(1, ...Samples.map((Sample) => Sample.n ?? 0))}
                unit={Metric.Unit || ''}
              />
            ) : (
              <Strip samples={MetricSamplesAsStatus(Samples) as HistorySample[]} />
            )}
          </Section>
        );
      })}
    </>
  );
}

const Styles = StyleSheet.create({
  Legend: { paddingHorizontal: Spacing.Tight },
  Section: { gap: Spacing.Small },
  Heading: { flexDirection: 'row', alignItems: 'center', gap: Spacing.Small },
  Dot: { width: 10, height: 10, borderRadius: 5 },
  HeadingText: { flex: 1, minWidth: 0 },
  Title: { fontSize: FontSize.Body, fontWeight: '600' },
  Sub: { fontSize: FontSize.Small },
  Badge: {
    fontSize: 10,
    fontWeight: '700',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  State: { fontSize: FontSize.Small, fontWeight: '600' },
});
