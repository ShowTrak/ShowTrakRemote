// Wording, formatting and state rules for the entity tabs.
//
// Each function here is the phone's copy of a rule the ShowTrak desktop applies
// in its view modal (ShowTrakServer's src/UI/js/app/lib/*), with the same
// strings, so a value reads the same on both screens. Pure and free of React,
// so the rules can be tested without rendering anything.

import type {
  AuditLogEntry,
  AudioEndpointView,
  ClientResourceAlarm,
  ClientView,
  DisplayView,
  FreeKioskDisplayMode,
  FreeKioskMetricCatalog,
  FreeKioskMetricValue,
  FreeKioskMetricView,
  FreeKioskTerminalView,
  MonitoringActionDef,
  MonitoringCheckView,
  MonitoringMethodView,
  MonitoringTargetView,
  NetworkInterfaceStatus,
  StorageVolumeView,
  UsbDeviceView,
} from '@showtrak/server-sdk';

import type { BlockState } from './timeline';
import type { EntityTabKey } from './entity-tabs';

/** A state plus the words beside it, as every status card shows. */
export interface LiveStatus {
  state: BlockState;
  text: string;
}

// --- Numbers -----------------------------------------------------------------

/** "<1ms", "42ms", or nothing when there is no reading. */
export function FormatLatency(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return '';
  if (ms < 1) return '<1ms';
  return `${Math.round(ms)}ms`;
}

/** "30s", "2m", "2m 30s". */
export function FormatInterval(ms: number | null | undefined): string {
  const Value = Number(ms) > 0 ? Number(ms) : 0;
  if (Value < 60_000) return `${Math.round(Value / 1000)}s`;
  const Minutes = Math.floor(Value / 60_000);
  const Seconds = Math.round((Value % 60_000) / 1000);
  return Seconds ? `${Minutes}m ${Seconds}s` : `${Minutes}m`;
}

/** "3d 4h", "4h 12m", "12m 5s", "5s". */
export function FormatDuration(seconds: number | null | undefined): string {
  const Total = Math.max(0, Math.floor(Number(seconds) || 0));
  const Days = Math.floor(Total / 86_400);
  const Hours = Math.floor((Total % 86_400) / 3600);
  const Minutes = Math.floor((Total % 3600) / 60);
  const Secs = Total % 60;
  if (Days) return `${Days}d ${Hours}h`;
  if (Hours) return `${Hours}h ${Minutes}m`;
  if (Minutes) return `${Minutes}m ${Secs}s`;
  return `${Secs}s`;
}

/**
 * Bytes, as the desktop's storage tab words them: binary units, rounded DOWN
 * (a volume with 9.96 GB free is not reported as having 10), one decimal under
 * a hundred.
 */
export function FormatStorageBytes(bytes: number | null | undefined): string {
  const Units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let Value = Math.max(0, Number(bytes) || 0);
  let Unit = 0;
  while (Value >= 1024 && Unit < Units.length - 1) {
    Value /= 1024;
    Unit += 1;
  }
  if (Unit === 0 || Value >= 100) return `${Math.floor(Value)} ${Units[Unit]}`;
  return `${(Math.floor(Value * 10) / 10).toFixed(1)} ${Units[Unit]}`;
}

/** Memory: "3.2 GB", "16 GB". One decimal under ten. */
export function FormatMemory(bytes: number | null | undefined): string {
  const Units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let Value = Math.max(0, Number(bytes) || 0);
  let Unit = 0;
  while (Value >= 1024 && Unit < Units.length - 1) {
    Value /= 1024;
    Unit += 1;
  }
  return `${Value.toFixed(Unit === 0 || Value >= 10 ? 0 : 1)} ${Units[Unit]}`;
}

/** "48 kHz", "44.1 kHz". */
export function FormatSampleRate(hz: number | null | undefined): string | null {
  if (hz == null || !Number.isFinite(hz)) return null;
  const Khz = hz / 1000;
  return `${Number.isInteger(Khz) ? Khz : Khz.toFixed(1)} kHz`;
}

/** "62°C", "61.5°C". */
export function FormatCelsius(value: number): string {
  return `${Number.isInteger(value) ? value : value.toFixed(1)}°C`;
}

/** "3 Nov, 14:05" in the phone's locale. */
export function FormatWhen(at: number | null | undefined): string | null {
  if (!at) return null;
  try {
    return new Date(at).toLocaleString([], {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return null;
  }
}

function Plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

// --- Status wording ----------------------------------------------------------

/** Why something is offline, in the desk's words: a DNS or TLS fault is not a dead box. */
export function FormatMonitorStatus(error: string | null | undefined): string {
  const Text = String(error || '').trim();
  if (!Text) return 'Offline';
  if (
    /timed?\s*out|timeout|unreachable|refused|reset|network\s+is\s+unreachable|no\s+route\s+to\s+host|socket\s+hang\s+up|econnrefused|econnreset|ehostunreach|enetunreach/i.test(
      Text
    )
  ) {
    return 'Offline';
  }
  if (/enotfound|eai_again|nxdomain|dns|name\s+or\s+service\s+not\s+known/i.test(Text)) {
    return 'DNS Error';
  }
  if (
    /cert|certificate|tls|ssl|self\s*signed|unable\s+to\s+verify|hostname\/?ip\s+does\s+not\s+match/i.test(
      Text
    )
  ) {
    return 'TLS Error';
  }
  const Http = Text.match(/\bHTTP\s+(\d{3})\b/i);
  if (Http) return `HTTP ${Http[1]}`;
  return Text;
}

/** The words beside a monitor's or check's timeline. */
export function LiveStatusText(
  state: BlockState | 'UNAVAILABLE',
  latencyMs?: number | null,
  error?: string | null
): string {
  switch (state) {
    case 'IDLE':
      return 'Idle';
    case 'UNAVAILABLE':
      return 'No checks configured';
    case 'OFFLINE':
      return FormatMonitorStatus(error);
    case 'DEGRADED':
      return error ? `Degraded · ${error}` : 'Degraded';
    default: {
      const Latency = FormatLatency(latencyMs);
      return Latency ? `Online · ${Latency}` : 'Online';
    }
  }
}

/**
 * A client's own status line: Identifying, Starting Up, Degraded, Online, Offline.
 *
 * `blocked` is the word for a client that is there but not let in (Refused or
 * Refusing, from lib/client-connection's BlockedStatusWord), said where
 * Offline would be. Passed in so this file stays free of imports to run under
 * the tests.
 */
export function ClientStatusText(client: ClientView, blocked?: string | null): string {
  if (client.Identifying) return 'Identifying';
  if (!client.Online) return blocked || 'Offline';
  if (client.Degraded) return 'Degraded';
  if (client.Initialising) return 'Starting Up';
  return 'Online';
}

// --- Alarmed tabs ------------------------------------------------------------

const WARNING_TABS: Record<string, EntityTabKey> = {
  'Missing USB Device': 'usb',
  'USB Device Moved': 'usb',
  'USB Firmware Changed': 'usb',
  'USB Device Error': 'usb',
  'Missing Storage Volume': 'storage',
  'Low Disk Space': 'storage',
  'Storage Volume Read-Only': 'storage',
  'Storage Health Warning': 'storage',
  'Missing Display': 'video',
  'Display Configuration Changed': 'video',
  'Missing Audio Device': 'audio',
  'Audio Device Not Default': 'audio',
  'Audio Format Changed': 'audio',
  'Audio Device Muted': 'audio',
  'Audio Level Out Of Range': 'audio',
  'Missing Network Interface': 'network',
  'Network Address Changed': 'network',
  'Network Router Changed': 'network',
  'Monitored Application Issue': 'apps',
  'Application Not Responding': 'apps',
  'Application Not In Foreground': 'apps',
  'High CPU Usage': 'usage',
  'High Memory Usage': 'usage',
  'Restart Overdue': 'usage',
  'Running On Battery': 'power',
  'Battery Low': 'power',
  'Battery Not Charging': 'power',
  'High Temperature': 'power',
  'Thermal Throttling': 'power',
};

/** Which of a degraded client's tabs carry the alarm marker. Status always does. */
export function AlarmedClientTabs(client: ClientView): Set<EntityTabKey> {
  const Tabs = new Set<EntityTabKey>();
  if (!client.Degraded) return Tabs;
  Tabs.add('status');
  for (const Warning of client.DegradedWarnings || []) {
    const Tab = WARNING_TABS[Warning];
    if (Tab) Tabs.add(Tab);
  }
  return Tabs;
}

// --- Monitored-item badges ---------------------------------------------------

export type BadgeTone = 'plain' | 'monitored' | 'bad';

/** The pill on a hardware card: whether it is watched, and whether it is well. */
export interface ItemBadge {
  label: string;
  tone: BadgeTone;
  icon: 'check-circle-outline' | 'close-circle-outline' | 'help-circle-outline' | 'alert-outline';
}

const MONITOR: ItemBadge = { label: 'Not monitored', tone: 'plain', icon: 'check-circle-outline' };
const MONITORED: ItemBadge = {
  label: 'Monitored',
  tone: 'monitored',
  icon: 'check-circle-outline',
};
const UNREPORTED: ItemBadge = {
  label: 'Monitored',
  tone: 'monitored',
  icon: 'help-circle-outline',
};

function Bad(label: string, icon: ItemBadge['icon'] = 'alert-outline'): ItemBadge {
  return { label, tone: 'bad', icon };
}

export function UsbBadge(device: UsbDeviceView): ItemBadge {
  if (!device.IsCritical && !device.IsCriticalByName) return MONITOR;
  if (device.IsConnected === false) {
    return device.Missing ? Bad('Missing', 'close-circle-outline') : UNREPORTED;
  }
  const Issues = device.Issues || [];
  if (Issues.some((Issue) => Issue.Kind === 'missing')) return Bad('Short', 'close-circle-outline');
  if (Issues.length) return Bad('Changed');
  return MONITORED;
}

export function DisplayBadge(display: DisplayView): ItemBadge {
  if (!display.IsCritical) return MONITOR;
  if (display.Missing) return Bad('Missing', 'close-circle-outline');
  if (display.IsConnected === false) return UNREPORTED;
  if ((display.Issues || []).length || display.Mismatch) return Bad('Changed');
  return MONITORED;
}

/** The badge shared by storage, audio and network, which differ only in one word. */
export function TelemetryBadge(
  item: Pick<StorageVolumeView, 'IsCritical' | 'Missing' | 'IsConnected' | 'Issues'>,
  issueWord: 'Alarm' | 'Changed'
): ItemBadge {
  if (!item.IsCritical) return MONITOR;
  if (item.Missing) return Bad('Missing', 'close-circle-outline');
  if (!item.IsConnected) return UNREPORTED;
  if ((item.Issues || []).length) return Bad(issueWord);
  return MONITORED;
}

// --- Hardware wording --------------------------------------------------------

/** "Bus 1 · Port 1.2", from a USB location such as `1-1.2`. */
export function DescribeUsbLocation(location: string | null | undefined): string | null {
  const Parts = String(location || '')
    .split(',')
    .map((Part) => Part.trim())
    .filter((Part) => /^[A-Za-z0-9_:.()#/]+-[\d.]+$/.test(Part))
    .map((Part) => {
      const Dash = Part.lastIndexOf('-');
      return `Bus ${Part.slice(0, Dash)} · Port ${Part.slice(Dash + 1)}`;
    });
  return Parts.length ? Parts.join(', ') : null;
}

export function UsbTitle(device: UsbDeviceView): string {
  return `${device.ManufacturerName || 'Generic'} ${device.ProductName || 'USB Device'}`;
}

export function UsbSubtitle(device: UsbDeviceView): string {
  const HasSerial = !!device.SerialNumber?.trim();
  const Parts: string[] = [
    HasSerial
      ? String(device.SerialNumber)
      : device.IsCriticalByName
        ? `${device.ConnectedCount ?? 0} of ${device.Quantity ?? 1} connected`
        : 'No serial number',
  ];
  if (device.IsConnected === false) {
    if (HasSerial) Parts.push('Not connected');
    return Parts.join(' · ');
  }
  const Location = DescribeUsbLocation(device.Location);
  if (Location) Parts.push(Location);
  if (device.FirmwareVersion) Parts.push(`Firmware ${device.FirmwareVersion}`);
  return Parts.join(' · ');
}

/** Every reason a USB device is not well, including a device error on an unwatched one. */
export function UsbIssueLines(device: UsbDeviceView): string[] {
  const Lines = (device.Issues || []).map((Issue) => Issue.Message);
  const State = device.DeviceState;
  if (State && State.ErrorCode) {
    const Line = State.Message
      ? `Device error: ${State.Message} (Code ${State.ErrorCode})`
      : `Device error (Code ${State.ErrorCode})`;
    if (!Lines.includes(Line)) Lines.push(Line);
  }
  return Lines;
}

export function DisplayTitle(display: DisplayView): string {
  return display.Label?.trim() || (display.Primary ? 'Primary Display' : 'Display');
}

export function DisplaySubtitle(display: DisplayView): string {
  if (display.IsConnected === false) {
    if (display.Missing) return 'Not connected';
    return display.Critical?.RequirePresent === false ? 'Not connected' : 'Not reported yet';
  }
  const Scale = display.ScaleFactor || 1;
  const Parts: string[] = [
    display.Width && display.Height
      ? `${Math.round(display.Width * Scale)} × ${Math.round(display.Height * Scale)}`
      : 'Resolution unavailable',
  ];
  if (display.RefreshRate) Parts.push(`${Math.round(display.RefreshRate)} Hz`);
  if (display.ScaleFactor) Parts.push(`${Math.round(display.ScaleFactor * 100)}%`);
  const Rotation = Number(display.Rotation || 0) % 360;
  if (Rotation) Parts.push(`Rotated ${Rotation}°`);
  return Parts.join(' · ');
}

const TRANSPORT: Record<string, string> = {
  builtin: 'Built-in',
  usb: 'USB',
  bluetooth: 'Bluetooth',
  hdmi: 'HDMI',
  displayport: 'DisplayPort',
  thunderbolt: 'Thunderbolt',
  firewire: 'FireWire',
  pci: 'PCI',
  network: 'Network',
  virtual: 'Virtual',
  aggregate: 'Aggregate',
  airplay: 'AirPlay',
};

export function AudioSubtitle(endpoint: AudioEndpointView): string {
  if (!endpoint.IsConnected) return endpoint.Missing ? 'Not connected' : 'Not reported yet';
  const Parts = [
    endpoint.Manufacturer,
    endpoint.Transport ? TRANSPORT[endpoint.Transport] : null,
    endpoint.Channels ? `${endpoint.Channels} ch` : null,
    FormatSampleRate(endpoint.SampleRate),
  ].filter(Boolean);
  return Parts.join(' · ');
}

/** The level and mute state, as text: the phone does not set levels. */
export function AudioLevelText(endpoint: AudioEndpointView): string | null {
  const Parts: string[] = [];
  if (endpoint.Volume != null) Parts.push(`Level ${Math.round(endpoint.Volume)}%`);
  if (endpoint.Muted != null) Parts.push(endpoint.Muted ? 'Muted' : 'Not muted');
  return Parts.length ? Parts.join(' · ') : null;
}

export function StorageTitle(volume: StorageVolumeView): string {
  return volume.Name || volume.Critical?.Name || volume.MountPoint;
}

export function StorageSubtitle(volume: StorageVolumeView): string {
  const Title = StorageTitle(volume);
  const Parts: string[] = [];
  if (volume.MountPoint !== Title) Parts.push(volume.MountPoint);
  if (!volume.IsConnected) {
    Parts.push(volume.Missing ? 'Not mounted' : 'Not reported');
    return Parts.join(' · ');
  }
  if (volume.FileSystem) Parts.push(volume.FileSystem);
  const Kind = { internal: 'Internal', external: 'External', network: 'Network' }[
    volume.Kind as 'internal'
  ];
  if (Kind) Parts.push(Kind);
  Parts.push(FormatStorageBytes(volume.TotalBytes));
  return Parts.join(' · ');
}

/** Used percentage and the "free of total" line, or null when there is no size. */
export function StorageUsage(
  volume: StorageVolumeView
): { usedPercent: number; text: string; low: boolean } | null {
  if (!volume.IsConnected || !(volume.TotalBytes > 0)) return null;
  const Used = 100 - (volume.FreeBytes / volume.TotalBytes) * 100;
  return {
    usedPercent: Math.max(0, Math.min(100, Used)),
    text: `${FormatStorageBytes(volume.FreeBytes)} free of ${FormatStorageBytes(volume.TotalBytes)}`,
    low: (volume.Issues || []).some(
      (Issue) => Issue.Kind === 'free_percent' || Issue.Kind === 'free_space'
    ),
  };
}

/** The address family an interface belongs under: its guarded one, else what it has. */
export function NetworkHomeFamily(item: NetworkInterfaceStatus): 'IPv4' | 'IPv6' {
  if (item.Critical?.Family) return item.Critical.Family;
  for (const Value of [item.Critical?.Address, item.Critical?.RangeStart, item.Critical?.Netmask]) {
    if (!Value) continue;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(Value)) return 'IPv4';
    if (Value.includes(':')) return 'IPv6';
  }
  if (FamilyAddresses(item, 'IPv4').length) return 'IPv4';
  if (FamilyAddresses(item, 'IPv6').length) return 'IPv6';
  return 'IPv4';
}

/** An interface's addresses in one family, routable before link-local. */
export function FamilyAddresses(item: NetworkInterfaceStatus, family: 'IPv4' | 'IPv6') {
  const Wanted = family === 'IPv4' ? ['IPv4', '4', 4] : ['IPv6', '6', 6];
  const List = (item.Addresses || []).filter((Address) => Wanted.includes(Address.family as never));
  const LinkLocal = (Address: string) => /^fe[89ab][0-9a-f]:/i.test(Address);
  return [...List].sort((A, B) => Number(LinkLocal(A.address)) - Number(LinkLocal(B.address)));
}

// --- Live states for the Status tab -----------------------------------------

export function UsbLiveState(devices: UsbDeviceView[], clientOnline: boolean): LiveStatus {
  if (!clientOnline) return { state: 'IDLE', text: 'Idle' };
  if (
    devices.some(
      (Device) => Device.Missing || (Device.Issues || []).some((I) => I.Kind === 'missing')
    )
  ) {
    return { state: 'OFFLINE', text: 'Disconnected' };
  }
  if (!devices.some((Device) => Device.IsConnected !== false)) {
    return { state: 'IDLE', text: 'Not Connected' };
  }
  const Messages = [
    ...new Set(devices.flatMap((Device) => (Device.Issues || []).map((I) => I.Message))),
  ];
  if (Messages.length) return { state: 'DEGRADED', text: Messages.join('; ') };
  return { state: 'ONLINE', text: 'Connected' };
}

export function DisplayLiveState(display: DisplayView, clientOnline: boolean): LiveStatus {
  if (!clientOnline) return { state: 'IDLE', text: 'Idle' };
  if (display.Missing) return { state: 'OFFLINE', text: 'Missing' };
  if (display.IsConnected === false) {
    return {
      state: 'IDLE',
      text: display.Critical?.RequirePresent === false ? 'Not Connected' : 'Not Reported',
    };
  }
  const Messages = (display.Issues || []).map((Issue) => Issue.Message);
  if (Messages.length) return { state: 'DEGRADED', text: Messages.join('; ') };
  if (display.Mismatch) return { state: 'DEGRADED', text: 'Configuration Changed' };
  return { state: 'ONLINE', text: 'Connected' };
}

/** Audio, network and storage share one shape of live state. */
export function TelemetryLiveState(
  item: Pick<StorageVolumeView, 'Missing' | 'IsConnected' | 'Issues'>,
  clientOnline: boolean,
  words: { missing: string; unreported: string; healthy: string }
): LiveStatus {
  if (!clientOnline) return { state: 'IDLE', text: 'Idle' };
  if (item.Missing) return { state: 'OFFLINE', text: words.missing };
  if (!item.IsConnected) return { state: 'IDLE', text: words.unreported };
  const Messages = (item.Issues || []).map((Issue) => Issue.Message);
  if (Messages.length) return { state: 'DEGRADED', text: Messages.join('; ') };
  return { state: 'ONLINE', text: words.healthy };
}

// --- System checks (Usage, Power & Thermal) ---------------------------------

export type SystemCheckKey = 'cpu' | 'ram' | 'uptime' | 'power' | 'thermal';

/** Which system-check card a resource alarm belongs to. */
export function AlarmCheck(key: ClientResourceAlarm['Key']): SystemCheckKey {
  if (key === 'battery' || key === 'charging' || key === 'power') return 'power';
  if (key === 'temperature' || key === 'thermal') return 'thermal';
  return key;
}

const THERMAL_LABEL: Record<string, string> = {
  nominal: 'Normal',
  fair: 'Fair',
  serious: 'Serious - throttling',
  critical: 'Critical - throttling hard',
};

export function ThermalStateLabel(state: string | null | undefined): string {
  return (state && THERMAL_LABEL[state]) || 'Unknown';
}

/** "High CPU usage - 97% (limit 90%) for 4m 10s", as the desk words an alarm. */
export function ResourceAlarmText(alarm: ClientResourceAlarm, now = Date.now()): string {
  const Labels: Record<ClientResourceAlarm['Key'], string> = {
    cpu: 'High CPU usage',
    ram: 'High memory usage',
    uptime: 'Restart overdue',
    power: 'Running on battery',
    battery: 'Battery low',
    charging: 'Battery not charging',
    temperature: 'High temperature',
    thermal: 'Throttling to cool down',
  };
  let Text = Labels[alarm.Key] || 'Alarm';
  if (alarm.Key !== 'power') {
    const Value =
      alarm.Value == null
        ? 'unknown'
        : alarm.Key === 'thermal'
          ? ThermalStateLabel(String(alarm.Value))
          : alarm.Key === 'uptime'
            ? FormatDuration(Number(alarm.Value) * 86_400)
            : alarm.Key === 'temperature'
              ? `${alarm.Value}°C`
              : `${alarm.Value}%`;
    Text += ` - ${Value}`;
  }
  if (alarm.Threshold != null) {
    const Limit =
      alarm.Key === 'uptime'
        ? `limit ${Plural(Number(alarm.Threshold), 'day')}`
        : alarm.Key === 'thermal'
          ? `allowed up to ${ThermalStateLabel(String(alarm.Threshold)).toLowerCase()}`
          : alarm.Key === 'battery'
            ? `minimum ${alarm.Threshold}%`
            : alarm.Key === 'charging'
              ? `must charge below ${alarm.Threshold}%`
              : alarm.Key === 'temperature'
                ? `limit ${alarm.Threshold}°C`
                : `limit ${alarm.Threshold}%`;
    Text += ` (${Limit})`;
  }
  if (alarm.Since) Text += ` for ${FormatDuration((now - alarm.Since) / 1000)}`;
  return Text;
}

/** Seconds of uptime, from the vitals' seconds or their "H:MM:SS" text. */
export function UptimeSeconds(client: ClientView): number | null {
  const Uptime = client.Vitals?.Uptime as { Seconds?: number; Formatted?: string } | undefined;
  if (typeof Uptime?.Seconds === 'number') return Uptime.Seconds;
  const Match = String(Uptime?.Formatted || '').match(/^(\d+):(\d{2}):(\d{2})$/);
  if (!Match) return null;
  return Number(Match[1]) * 3600 + Number(Match[2]) * 60 + Number(Match[3]);
}

/** A collector's state for a section: why there is nothing to show, if there isn't. */
export type CollectorState = 'outdated' | 'offline' | 'waiting' | 'unsupported' | 'error' | 'ok';

/** True when a version string is at least `min`. False when it carries no version at all. */
export function IsVersionAtLeast(
  version: string | null | undefined,
  min: [number, number, number]
) {
  const Match = String(version || '').match(/(\d+)\.(\d+)\.(\d+)/);
  if (!Match) return false;
  for (let Index = 0; Index < 3; Index += 1) {
    const Have = Number(Match[Index + 1]);
    const Need = min[Index] as number;
    if (Have !== Need) return Have > Need;
  }
  return true;
}

export function CollectorStateOf(
  client: ClientView,
  snapshot: { SampledAt?: number | null; Status?: { State?: string } | null } | null | undefined,
  minVersion: [number, number, number],
  outdatedOnlyWithoutStatus = false
): CollectorState {
  const Old = !IsVersionAtLeast(client.Version, minVersion);
  if (Old && (!outdatedOnlyWithoutStatus || !snapshot?.Status)) return 'outdated';
  if (!client.Online) return 'offline';
  if (!snapshot || snapshot.SampledAt == null || !snapshot.Status) return 'waiting';
  const State = snapshot.Status.State;
  if (State === 'unsupported' || State === 'error' || State === 'ok') return State;
  return 'waiting';
}

export function PlatformName(platform: string | null | undefined, os?: string): string {
  const Names: Record<string, string> = { darwin: 'macOS', win32: 'Windows', linux: 'Linux' };
  return (platform && (Names[platform] || platform)) || os || "this client's operating system";
}

// --- Monitoring targets ------------------------------------------------------

export function CheckLiveState(check: MonitoringCheckView): BlockState {
  if (check.LastChecked == null) return 'IDLE';
  if (!check.Online) return 'OFFLINE';
  return check.Degraded ? 'DEGRADED' : 'ONLINE';
}

export function TargetLiveStatus(target: MonitoringTargetView): LiveStatus {
  if (target.CheckCount > 0 && target.LastChecked == null)
    return { state: 'IDLE', text: 'Checking' };
  const State: BlockState | 'UNAVAILABLE' = target.Online
    ? target.Degraded
      ? 'DEGRADED'
      : 'ONLINE'
    : target.Checks.length
      ? 'OFFLINE'
      : 'UNAVAILABLE';
  return {
    state: State === 'UNAVAILABLE' ? 'IDLE' : State,
    text: LiveStatusText(State, target.LastLatencyMs, target.LastError),
  };
}

export function CheckTitle(check: MonitoringCheckView, method?: MonitoringMethodView): string {
  return check.Name || method?.Name || check.Method.toUpperCase() || 'Check';
}

/** One check type's actions on a target, and whether they can be sent. */
export interface ActionPanel {
  method: string;
  name: string;
  checks: MonitoringCheckView[];
  groups: Array<{ group: string; actions: MonitoringActionDef[] }>;
  scope: string;
  /** Set when every check of the type is offline: only AllowedWhileOffline actions may go. */
  blocked: string | null;
  note: string | null;
}

/** The Actions tab: a panel per check type that declares any. */
export function BuildActionPanels(
  target: MonitoringTargetView,
  methods: readonly MonitoringMethodView[]
): ActionPanel[] {
  const ById = new Map(methods.map((Method) => [Method.ID, Method]));
  const Order: string[] = [];
  const ByMethod = new Map<string, MonitoringCheckView[]>();
  for (const Check of target.Checks) {
    const Method = ById.get(Check.Method);
    if (!Method?.Actions?.length) continue;
    if (!ByMethod.has(Check.Method)) {
      ByMethod.set(Check.Method, []);
      Order.push(Check.Method);
    }
    ByMethod.get(Check.Method)?.push(Check);
  }

  return Order.map((Id) => {
    const Method = ById.get(Id) as MonitoringMethodView;
    const Checks = ByMethod.get(Id) || [];
    const Name = Method.Name || Id.toUpperCase();
    const Offline = Checks.filter((Check) => Check.LastChecked != null && !Check.Online).length;
    const AllOffline = Checks.length > 0 && Offline === Checks.length;
    const Blocked = AllOffline
      ? Checks.length === 1
        ? 'This check is offline; ShowTrak cannot reach the device'
        : `All ${Checks.length} ${Name} checks are offline; ShowTrak cannot reach them`
      : null;
    const StillAllowed = Method.Actions.filter((Action) => Action.AllowedWhileOffline).map(
      (Action) => Action.Label
    );
    const Note = Blocked
      ? `${Blocked}.${StillAllowed.length ? ` ${StillAllowed.join(', ')} can still be sent.` : ''}`
      : Offline
        ? `${Offline} of ${Checks.length} ${Name} checks ${Offline === 1 ? 'is' : 'are'} offline and will not respond.`
        : null;

    const Groups: ActionPanel['groups'] = [];
    for (const Action of Method.Actions) {
      const Group = Groups.find((Entry) => Entry.group === Action.Group);
      if (Group) Group.actions.push(Action);
      else Groups.push({ group: Action.Group, actions: [Action] });
    }

    return {
      method: Id,
      name: Name,
      checks: Checks,
      groups: Groups,
      scope:
        Checks.length === 1
          ? `Sent to this target's ${Name} check.`
          : `Sent to all ${Checks.length} of this target's ${Name} checks.`,
      blocked: Blocked,
      note: Note,
    };
  });
}

/** The choices for an action parameter: what the devices reported, else the declared ones. */
export function ActionParamOptions(
  param: NonNullable<MonitoringActionDef['Params']>[number],
  checks: readonly MonitoringCheckView[]
): Array<{ value: string; label: string }> {
  const Seen = new Map<string, string>();
  for (const Check of checks) {
    for (const Option of Check.ActionOptions?.[param.Key] || []) {
      if (!Seen.has(Option.value)) Seen.set(Option.value, Option.label);
    }
  }
  if (Seen.size) return [...Seen].map(([value, label]) => ({ value, label }));
  return (param.Options || []).map((Option) =>
    typeof Option === 'string'
      ? { value: Option, label: Option }
      : { value: Option.value, label: Option.label ?? Option.value }
  );
}

/** The toast the desk shows after an action, as one line. */
export function DescribeActionResult(
  label: string,
  error: string | null,
  summary: {
    Total: number;
    Succeeded: number;
    Failed: number;
    Results: Array<{ Error: string | null; Detail: string | null }>;
  } | null
): { ok: boolean; detail: string } {
  if (error) return { ok: false, detail: error };
  if (!summary) return { ok: false, detail: `${label}: no response.` };
  if (summary.Failed > 0) {
    const First = summary.Results.find((Result) => Result.Error)?.Error || 'failed';
    return { ok: false, detail: `${label}: ${summary.Succeeded}/${summary.Total} - ${First}` };
  }
  if (summary.Total === 1) return { ok: true, detail: summary.Results[0]?.Detail || label };
  return { ok: true, detail: `${label} sent to ${summary.Total} monitors` };
}

// --- FreeKiosk ---------------------------------------------------------------

/** Which registry sections each kiosk tab shows. Misc gathers the rest. */
export const KIOSK_TAB_SECTIONS: Record<
  'content' | 'screen' | 'battery' | 'network' | 'misc',
  string[]
> = {
  content: ['Content'],
  screen: ['Screen'],
  battery: ['Battery'],
  network: ['Network'],
  misc: ['Device', 'Audio', 'Rotation', 'Sensors', 'Storage', 'Memory', 'Poll'],
};

export const KIOSK_MODE_LABEL: Record<FreeKioskDisplayMode, string> = {
  webview: 'WebView',
  external_app: 'External app',
  media_player: 'Media player',
};

export function KioskMode(terminal: FreeKioskTerminalView): FreeKioskDisplayMode {
  const Mode = terminal.Settings?.DisplayMode;
  return Mode === 'external_app' || Mode === 'media_player' ? Mode : 'webview';
}

function Truthy(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value;
  if (value == null || value === '') return null;
  const Text = String(value).toLowerCase();
  if (['true', '1', 'yes'].includes(Text)) return true;
  if (['false', '0', 'no'].includes(Text)) return false;
  return null;
}

/** Whether a kiosk section is being monitored. */
export function KioskSectionMonitored(
  terminal: FreeKioskTerminalView,
  catalog: FreeKioskMetricCatalog,
  section: string
): boolean {
  const Group = catalog.Groups.find((Entry) => Entry.Key === section);
  if (Group?.Fixed) return true;
  const Stored = terminal.Settings?.[`G_${section}_On`];
  if (Stored == null || Stored === '') return Group ? Group.DefaultOn : true;
  return Truthy(Stored) ?? true;
}

export function KioskMetricApplies(
  metric: FreeKioskMetricView,
  mode: FreeKioskDisplayMode
): boolean {
  return !metric.RequiresMode?.length || metric.RequiresMode.includes(mode);
}

export function KioskAlarmArmed(terminal: FreeKioskTerminalView, key: string): boolean {
  return terminal.Settings?.[`A_${key}_On`] === true;
}

export function KioskOperator(
  terminal: FreeKioskTerminalView,
  metric: FreeKioskMetricView
): string {
  const Stored = String(terminal.Settings?.[`A_${metric.Key}_Op`] ?? '');
  if (metric.Operators.includes(Stored)) return Stored;
  return metric.DefaultOperator || metric.Operators[0] || '';
}

/** Every armed reading, in registry order, for the Status tab. */
export function ArmedKioskMetrics(
  terminal: FreeKioskTerminalView,
  catalog: FreeKioskMetricCatalog
): FreeKioskMetricView[] {
  const Mode = KioskMode(terminal);
  const Order = catalog.Sections;
  return [...catalog.Metrics]
    .filter(
      (Metric) =>
        KioskSectionMonitored(terminal, catalog, Metric.Section) &&
        KioskMetricApplies(Metric, Mode) &&
        KioskAlarmArmed(terminal, Metric.Key)
    )
    .sort((A, B) => Order.indexOf(A.Section) - Order.indexOf(B.Section));
}

/** A reading as the desk words it: units, durations, sizes, Yes/No, "-" for nothing. */
export function FormatMetricValue(
  metric: Pick<FreeKioskMetricView, 'Type' | 'Unit' | 'Decimals' | 'Format'>,
  value: FreeKioskMetricValue | undefined
): string {
  if (value == null || value === '') return '-';
  if (metric.Type === 'boolean') {
    const Bool = Truthy(value);
    return Bool == null ? '-' : Bool ? 'Yes' : 'No';
  }
  if (metric.Type === 'number') {
    const Number_ = Number(value);
    if (!Number.isFinite(Number_)) return '-';
    if (metric.Format === 'duration') return FormatDuration(Number_);
    if (metric.Format === 'megabytes') {
      return Number_ >= 1024 ? `${(Number_ / 1024).toFixed(1)} GB` : `${Math.round(Number_)} MB`;
    }
    const Text = Number_.toFixed(metric.Decimals ?? 0);
    if (!metric.Unit) return Text;
    return metric.Unit === '%' ? `${Text}%` : `${Text} ${metric.Unit}`;
  }
  const Text = String(value);
  if (metric.Format === 'url' && Text.length > 60) return `${Text.slice(0, 60)}...`;
  return Text;
}

/** What a breaching reading should have been: the complement of the stored breach rule. */
export function DescribeExpected(
  terminal: FreeKioskTerminalView,
  metric: FreeKioskMetricView
): string {
  const Operator = KioskOperator(terminal, metric);
  const Raw = terminal.Settings?.[`A_${metric.Key}_V`] as FreeKioskMetricValue;
  const Raw2 = terminal.Settings?.[`A_${metric.Key}_V2`] as FreeKioskMetricValue;
  const Format = (Value: FreeKioskMetricValue) => {
    if (metric.ThresholdUnit && Value != null && Value !== '') {
      const Rounded = Math.round(Number(Value) * 100) / 100;
      const Unit = Rounded === 1 ? metric.ThresholdUnit.replace(/s$/, '') : metric.ThresholdUnit;
      return `${Rounded} ${Unit}`;
    }
    return FormatMetricValue(metric, Value);
  };
  const X = Format(Raw);
  const Y = Format(Raw2);
  switch (Operator) {
    case 'below':
      return `expected at least ${X}`;
    case 'above':
      return `expected at most ${X}`;
    case 'outside':
      return `expected ${X} to ${Y}`;
    case 'inside':
      return `expected outside ${X} to ${Y}`;
    case 'is':
      return `expected anything but ${X}`;
    case 'isNot':
      return `expected ${X}`;
    case 'contains':
      return `expected not to contain "${X}"`;
    case 'notContains':
      return `expected to contain "${X}"`;
    case 'changes':
      return 'expected to stay the same';
    case 'decreases':
      return 'expected never to go backwards';
    default:
      return '';
  }
}

// --- Audit log ---------------------------------------------------------------

/** "Today", "Yesterday", or "Mon 3 Nov". */
export function AuditDayLabel(at: number, now = Date.now()): string {
  const Day = (Value: number) => {
    const Date_ = new Date(Value);
    return new Date(Date_.getFullYear(), Date_.getMonth(), Date_.getDate()).getTime();
  };
  const Diff = Math.round((Day(now) - Day(at)) / 86_400_000);
  if (Diff === 0) return 'Today';
  if (Diff === 1) return 'Yesterday';
  return new Date(at).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

/** "14:05:33". */
export function AuditTime(at: number): string {
  const Date_ = new Date(at);
  const Pad = (Value: number) => String(Value).padStart(2, '0');
  return `${Pad(Date_.getHours())}:${Pad(Date_.getMinutes())}:${Pad(Date_.getSeconds())}`;
}

/** One changed field: "Nickname FOH → Front of House", or "API key Changed". */
export function AuditChangeText(change: AuditLogEntry['Changes'][number]): string {
  if (change.From === null && change.To === 'Changed') return `${change.Field} Changed`;
  return `${change.Field} ${change.From ?? 'None'} → ${change.To ?? 'None'}`;
}

/** "Action · ShowTrak Remote (iPad)"; nothing for status changes. */
export function AuditMeta(entry: AuditLogEntry): string | null {
  if (entry.Category === 'status') return null;
  const Kind = entry.Category === 'edit' ? 'Edit' : 'Action';
  return entry.Source ? `${Kind} · ${entry.Source}` : Kind;
}

/** Merge a page into what is already loaded: by ID, newest first, capped. */
export function MergeAuditEntries(
  current: readonly AuditLogEntry[],
  incoming: readonly AuditLogEntry[],
  cap = 2000
): AuditLogEntry[] {
  const ById = new Map<number, AuditLogEntry>();
  for (const Entry of [...current, ...incoming]) ById.set(Entry.ID, Entry);
  return [...ById.values()].sort((A, B) => B.ID - A.ID).slice(0, cap);
}
