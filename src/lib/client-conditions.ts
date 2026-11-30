// What watching a client's hardware sends, decided without React.
//
// Every hardware card on the desk has a Monitor toggle and, once monitored, a
// conditions table whose ticks and limits save as they change. These are the
// desk's rules (ShowTrakServer's src/UI/js/app/lib/usb-devices.ts, displays.ts,
// audio-devices.ts, network-interfaces.ts, storage-volumes.ts, applications.ts
// and system-health.ts), so a card edited here and one edited at the desk send
// the same request.
//
// The shape is the same for every kind. A card's conditions are a flat set of
// FIELDS - a tick is a boolean, a limit is text ('' while unticked) - read from
// what the server says is being watched. The screen changes one field and asks
// for the request that set describes. Re-marking an item that is already
// monitored updates its conditions in place, which is what makes that work.
//
// Monitoring a new item sends only its identity: the server captures the
// baseline (the port, the resolution, the address) from what the client
// reports, and applies its own first-mark defaults.

export type ConditionFields = Record<string, boolean | string>;

/** An rpc call: channel and arguments after the client's UUID. */
export interface ConditionCall {
  channel: string;
  args: unknown[];
}

export type ConditionResult = { call: ConditionCall } | { error: string };

/**
 * Tick or untick one field. A boolean flips; a limit ticked from empty takes
 * its default (what the desk fills in), and unticked becomes ''.
 */
export function ToggleField(
  fields: ConditionFields,
  field: string,
  fallback: string | boolean = true
): ConditionFields {
  const Current = fields[field];
  if (typeof Current === 'boolean' || typeof fallback === 'boolean') {
    return { ...fields, [field]: !Current };
  }
  return { ...fields, [field]: Current ? '' : String(fallback) };
}

/** Whether a field reads as ticked. */
export function IsTicked(fields: ConditionFields, field: string): boolean {
  const Value = fields[field];
  return typeof Value === 'boolean' ? Value : !!String(Value ?? '').trim();
}

// --- USB -----------------------------------------------------------------------

interface UsbLike {
  SerialNumber?: string | null;
  ManufacturerName?: string | null;
  ProductName?: string | null;
  IsCritical?: boolean;
  IsCriticalByName?: boolean;
  Critical?: {
    Location?: unknown;
    FirmwareVersion?: string | null;
    RequireNoError?: boolean;
  } | null;
}

/** How a device is guarded: by its serial when it has one, else by its name. */
export function UsbGuardMode(device: UsbLike): 'serial' | 'name' {
  return typeof device.SerialNumber === 'string' && device.SerialNumber.trim() ? 'serial' : 'name';
}

function UsbMark(device: UsbLike, options: Record<string, boolean>): ConditionCall {
  return UsbGuardMode(device) === 'serial'
    ? {
        channel: 'MarkClientUSBDeviceCritical',
        args: [{ SerialNumber: String(device.SerialNumber).trim(), ...options }],
      }
    : {
        channel: 'MarkClientUSBNameCritical',
        args: [
          {
            ManufacturerName: device.ManufacturerName || null,
            ProductName: device.ProductName || null,
            ...options,
          },
        ],
      };
}

/** Start or stop monitoring a USB device. */
export function UsbMonitorCall(device: UsbLike, monitor: boolean): ConditionCall {
  if (monitor) return UsbMark(device, {});
  return UsbGuardMode(device) === 'serial'
    ? {
        channel: 'RemoveClientUSBDeviceCritical',
        args: [String(device.SerialNumber).trim()],
      }
    : {
        channel: 'RemoveClientUSBNameCritical',
        args: [
          {
            ManufacturerName: device.ManufacturerName || null,
            ProductName: device.ProductName || null,
          },
        ],
      };
}

/**
 * A monitored device's ticks. The device-error tick exists only where the
 * client can read device state; elsewhere it is left out, so saving never
 * switches off the stored default.
 */
export function UsbFields(device: UsbLike, deviceStateKnown: boolean): ConditionFields {
  const Critical = device.Critical || {};
  const Fields: ConditionFields = {
    CheckLocation: Critical.Location != null,
    CheckFirmware: Critical.FirmwareVersion != null,
  };
  if (deviceStateKnown) Fields.RequireNoError = !!Critical.RequireNoError;
  return Fields;
}

export function UsbConditionCall(device: UsbLike, fields: ConditionFields): ConditionCall {
  const Options: Record<string, boolean> = {
    CheckLocation: !!fields.CheckLocation,
    CheckFirmware: !!fields.CheckFirmware,
  };
  if (fields.RequireNoError !== undefined) Options.RequireNoError = !!fields.RequireNoError;
  return UsbMark(device, Options);
}

// --- Displays ------------------------------------------------------------------

export const DISPLAY_FIELDS = [
  'CheckResolution',
  'CheckRefreshRate',
  'CheckScale',
  'CheckRotation',
  'RequirePrimary',
  'CheckPosition',
] as const;

interface DisplayLike {
  DisplayID?: string | null;
  Critical?: {
    Width?: number | null;
    RefreshRate?: number | null;
    ScaleFactor?: number | null;
    Rotation?: number | null;
    RequirePrimary?: boolean;
    PositionX?: number | null;
  } | null;
}

export function DisplayMonitorCall(display: DisplayLike, monitor: boolean): ConditionCall {
  const Id = String(display.DisplayID || '');
  return monitor
    ? { channel: 'MarkClientDisplayCritical', args: [{ DisplayID: Id }] }
    : { channel: 'RemoveClientDisplayCritical', args: [Id] };
}

export function DisplayFields(display: DisplayLike): ConditionFields {
  const Critical = display.Critical || {};
  return {
    CheckResolution: Critical.Width != null,
    CheckRefreshRate: Critical.RefreshRate != null,
    CheckScale: Critical.ScaleFactor != null,
    CheckRotation: Critical.Rotation != null,
    RequirePrimary: !!Critical.RequirePrimary,
    CheckPosition: Critical.PositionX != null,
  };
}

/** Every tick travels; the connected tick is locked on and never sent. */
export function DisplayConditionCall(display: DisplayLike, fields: ConditionFields): ConditionCall {
  const Payload: Record<string, unknown> = { DisplayID: String(display.DisplayID || '') };
  for (const Field of DISPLAY_FIELDS) Payload[Field] = !!fields[Field];
  return { channel: 'MarkClientDisplayCritical', args: [Payload] };
}

// --- Audio ---------------------------------------------------------------------

export type AudioControlScope = 'device' | 'default' | 'none';

export interface AudioCapabilitiesLike {
  DefaultDevice?: boolean;
  Channels?: boolean;
  SampleRate?: boolean;
  InputVolume?: AudioControlScope | string;
  OutputVolume?: AudioControlScope | string;
  InputMute?: AudioControlScope | string;
  OutputMute?: AudioControlScope | string;
}

interface AudioLike {
  EndpointID: string;
  Direction: 'input' | 'output' | string;
  IsConnected?: boolean;
  IsDefault?: boolean;
  Volume?: number | null;
  Muted?: boolean | null;
  Critical?: {
    RequireDefault?: boolean;
    RequireUnmuted?: boolean;
    Channels?: number | null;
    SampleRate?: number | null;
    MinVolume?: number | null;
    MaxVolume?: number | null;
  } | null;
}

function AudioScope(
  capabilities: AudioCapabilitiesLike | null | undefined,
  direction: string,
  kind: 'Volume' | 'Mute'
): string {
  if (!capabilities) return 'none';
  const Value =
    kind === 'Volume'
      ? direction === 'input'
        ? capabilities.InputVolume
        : capabilities.OutputVolume
      : direction === 'input'
        ? capabilities.InputMute
        : capabilities.OutputMute;
  return Value || 'none';
}

/**
 * Whether an endpoint's level or mute can be changed from here. Only a
 * connected endpoint can be; a platform that controls only the default device
 * offers control of that one alone. (The desk's CanControlAudio.)
 */
export function CanControlAudio(
  endpoint: AudioLike,
  capabilities: AudioCapabilitiesLike | null | undefined,
  kind: 'Volume' | 'Mute'
): boolean {
  if (!endpoint.IsConnected) return false;
  const Scope = AudioScope(capabilities, endpoint.Direction, kind);
  return Scope === 'device' || (Scope === 'default' && !!endpoint.IsDefault);
}

/**
 * Whether a level or mute condition can be held: what a connected endpoint
 * reports, or what the platform promises for one that is not.
 */
export function AudioReadable(
  endpoint: AudioLike,
  capabilities: AudioCapabilitiesLike | null | undefined,
  kind: 'Volume' | 'Mute'
): boolean {
  if (!endpoint.IsConnected) return AudioScope(capabilities, endpoint.Direction, kind) !== 'none';
  return (kind === 'Volume' ? endpoint.Volume : endpoint.Muted) != null;
}

export function AudioMonitorCall(endpoint: AudioLike, monitor: boolean): ConditionCall {
  return monitor
    ? { channel: 'MarkClientAudioDeviceCritical', args: [{ EndpointID: endpoint.EndpointID }] }
    : { channel: 'RemoveClientAudioDeviceCritical', args: [endpoint.EndpointID] };
}

export function AudioFields(endpoint: AudioLike): ConditionFields {
  const Critical = endpoint.Critical || {};
  return {
    RequireDefault: !!Critical.RequireDefault,
    RequireUnmuted: !!Critical.RequireUnmuted,
    CheckChannels: Critical.Channels != null,
    CheckSampleRate: Critical.SampleRate != null,
    MinVolume: Critical.MinVolume != null ? String(Critical.MinVolume) : '',
    MaxVolume: Critical.MaxVolume != null ? String(Critical.MaxVolume) : '',
  };
}

/** Ticking a level bound with nothing typed starts from the level it is at now. */
export function AudioBoundDefault(endpoint: AudioLike, field: 'MinVolume' | 'MaxVolume'): string {
  if (endpoint.Volume != null) return String(endpoint.Volume);
  return field === 'MinVolume' ? '0' : '100';
}

export function AudioConditionCall(endpoint: AudioLike, fields: ConditionFields): ConditionResult {
  const Level = (Raw: unknown, Name: string): number | null | { error: string } => {
    const Trimmed = String(Raw ?? '').trim();
    if (!Trimmed) return null;
    const Value = Number(Trimmed);
    if (!Number.isFinite(Value) || Value < 0 || Value > 100) {
      return { error: `${Name} level must be between 0 and 100` };
    }
    return Math.round(Value);
  };
  const Min = Level(fields.MinVolume, 'Minimum');
  if (Min !== null && typeof Min === 'object') return Min;
  const Max = Level(fields.MaxVolume, 'Maximum');
  if (Max !== null && typeof Max === 'object') return Max;
  if (Min !== null && Max !== null && Min > Max) {
    return { error: 'The minimum level cannot be above the maximum' };
  }
  return {
    call: {
      channel: 'MarkClientAudioDeviceCritical',
      args: [
        {
          EndpointID: endpoint.EndpointID,
          RequireDefault: !!fields.RequireDefault,
          RequireUnmuted: !!fields.RequireUnmuted,
          CheckChannels: !!fields.CheckChannels,
          CheckSampleRate: !!fields.CheckSampleRate,
          MinVolume: Min,
          MaxVolume: Max,
        },
      ],
    },
  };
}

/** A slider or typed level as a whole 0–100, or null when it is not one. */
export function ClampLevel(value: unknown): number | null {
  const Parsed = Number(value);
  if (!Number.isFinite(Parsed)) return null;
  return Math.max(0, Math.min(100, Math.round(Parsed)));
}

// --- Network -------------------------------------------------------------------

/** An IPv4 or IPv6 address as a number, for range comparisons; null when it is not one. */
export function ParseIP(value: unknown): { family: 4 | 6; value: bigint } | null {
  const Text = String(value ?? '').trim();
  if (!Text) return null;
  const V4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(Text);
  if (V4) {
    const Parts = V4.slice(1).map(Number);
    if (Parts.some((Part) => Part > 255)) return null;
    return {
      family: 4,
      value: Parts.reduce((Sum, Part) => (Sum << 8n) + BigInt(Part), 0n),
    };
  }
  if (!Text.includes(':') || /[^0-9a-fA-F:]/.test(Text)) return null;
  const Halves = Text.split('::');
  if (Halves.length > 2) return null;
  const Head = Halves[0] ? Halves[0].split(':') : [];
  const Tail = Halves.length === 2 && Halves[1] ? Halves[1].split(':') : [];
  const Missing = 8 - Head.length - Tail.length;
  if (Halves.length === 1 ? Head.length !== 8 : Missing < 1) return null;
  const Groups = [...Head, ...Array(Halves.length === 2 ? Missing : 0).fill('0'), ...Tail];
  if (Groups.some((Group) => !/^[0-9a-fA-F]{1,4}$/.test(Group))) return null;
  return {
    family: 6,
    value: Groups.reduce((Sum, Group) => (Sum << 16n) + BigInt(parseInt(Group, 16)), 0n),
  };
}

function FormatIPv4(Value: bigint): string {
  return [24n, 16n, 8n, 0n].map((Shift) => String((Value >> Shift) & 255n)).join('.');
}

/**
 * The usable host range of the subnet an address sits in: what ticking "IP
 * range" starts from. 10.0.0.5/255.255.255.0 gives 10.0.0.1–10.0.0.254. A /31,
 * a /32, or anything that is not IPv4 gives just the address itself.
 */
export function SubnetHostRange(address: unknown, netmask: unknown): [string, string] | null {
  const Parsed = ParseIP(address);
  if (!Parsed) return null;
  const Self = String(address).trim();
  const Mask = ParseIP(netmask);
  if (Parsed.family !== 4 || !Mask || Mask.family !== 4) return [Self, Self];
  const Network = Parsed.value & Mask.value;
  const Broadcast = Network | (0xffffffffn ^ Mask.value);
  if (Broadcast - Network < 2n) return [Self, Self];
  return [FormatIPv4(Network + 1n), FormatIPv4(Broadcast - 1n)];
}

interface InterfaceLike {
  Name: string;
  Critical?: {
    Address?: string | null;
    RangeStart?: string | null;
    RangeEnd?: string | null;
    Netmask?: string | null;
    Gateway?: string | null;
  } | null;
}

export function NetworkMonitorCall(
  item: InterfaceLike,
  family: 'IPv4' | 'IPv6',
  monitor: boolean
): ConditionCall {
  return monitor
    ? { channel: 'MarkClientNetworkInterfaceCritical', args: [{ Name: item.Name, Family: family }] }
    : { channel: 'RemoveClientNetworkInterfaceCritical', args: [item.Name] };
}

export function NetworkFields(item: InterfaceLike): ConditionFields {
  const Critical = item.Critical || {};
  const Ranged = !!(Critical.RangeStart && Critical.RangeEnd);
  return {
    Address: Critical.Address || '',
    RangeStart: Ranged ? Critical.RangeStart! : '',
    RangeEnd: Ranged ? Critical.RangeEnd! : '',
    Netmask: Critical.Netmask || '',
    Gateway: Critical.Gateway || '',
  };
}

/**
 * What ticking each empty row fills in: the interface's current values, from
 * its primary address in the family it is monitored under.
 */
export function NetworkDefaults(
  primary: { address?: string | null; netmask?: string | null } | null | undefined,
  gateway: string | null | undefined
): { Address: string; Range: [string, string]; Netmask: string; Gateway: string } {
  const Address = primary?.address ? String(primary.address) : '';
  return {
    Address,
    Range: (primary && SubnetHostRange(primary.address, primary.netmask)) || ['', ''],
    Netmask: primary?.netmask ? String(primary.netmask) : '',
    Gateway: gateway || '',
  };
}

/** Every value travels; an empty one stops guarding it. */
export function NetworkConditionCall(
  item: InterfaceLike,
  fields: ConditionFields
): ConditionResult {
  const Values: Record<string, string | null> = {};
  for (const [Key, What] of [
    ['Address', 'IP address'],
    ['RangeStart', 'Range start'],
    ['RangeEnd', 'Range end'],
    ['Netmask', 'Subnet mask'],
    ['Gateway', 'Router'],
  ] as const) {
    const Text = String(fields[Key] ?? '').trim();
    if (!Text) {
      Values[Key] = null;
      continue;
    }
    if (!ParseIP(Text)) return { error: `${What} "${Text}" is not an IP address` };
    Values[Key] = Text;
  }
  if (!!Values.RangeStart !== !!Values.RangeEnd) {
    return { error: 'An IP range needs both a start and an end' };
  }
  if (Values.RangeStart && Values.RangeEnd) {
    const Start = ParseIP(Values.RangeStart)!;
    const End = ParseIP(Values.RangeEnd)!;
    if (Start.family !== End.family) {
      return { error: 'Both ends of an IP range must be the same kind of address' };
    }
    if (Start.value > End.value) {
      return { error: 'The start of an IP range cannot be after its end' };
    }
  }
  return {
    call: {
      channel: 'MarkClientNetworkInterfaceCritical',
      args: [{ Name: item.Name, ...Values }],
    },
  };
}

// --- Storage -------------------------------------------------------------------

/** The limits the server accepts (mirrors ClientManager/storage). */
export const STORAGE_LIMITS = {
  MinFreePercent: { min: 1, max: 99, unit: '%' },
  MinFreeGB: { min: 1, max: 1024 * 1024, unit: 'GB' },
} as const;

const BYTES_PER_GB = 1024 ** 3;

interface VolumeLike {
  MountPoint: string;
  TotalBytes?: number | null;
  Critical?: {
    MinFreePercent?: number | null;
    MinFreeGB?: number | null;
    RequireWritable?: boolean;
    RequireHealthy?: boolean;
  } | null;
}

export function StorageMonitorCall(volume: VolumeLike, monitor: boolean): ConditionCall {
  return monitor
    ? { channel: 'MarkClientStorageVolumeCritical', args: [{ MountPoint: volume.MountPoint }] }
    : { channel: 'RemoveClientStorageVolumeCritical', args: [volume.MountPoint] };
}

/** What ticking the percentage row fills in (the server's first-mark default). */
export const DEFAULT_MIN_FREE_PERCENT = '10';

/**
 * What ticking the GB row fills in: a tenth of the volume, between 1 and 50 GB,
 * so a small card is not held to more than it can ever hold free.
 */
export function DefaultMinFreeGB(volume: VolumeLike): string {
  const Total = Number(volume.TotalBytes);
  if (!(Total > 0)) return '10';
  return String(Math.min(50, Math.max(1, Math.floor(Total / BYTES_PER_GB / 10))));
}

/**
 * A monitored volume's fields. A yes/no condition this volume cannot report is
 * left out, which keeps whatever is stored.
 */
export function StorageFields(
  volume: VolumeLike,
  supported: { writable: boolean; healthy: boolean }
): ConditionFields {
  const Critical = volume.Critical || {};
  const Fields: ConditionFields = {
    MinFreePercent: Critical.MinFreePercent != null ? String(Critical.MinFreePercent) : '',
    MinFreeGB: Critical.MinFreeGB != null ? String(Critical.MinFreeGB) : '',
  };
  if (supported.writable || Critical.RequireWritable) {
    Fields.RequireWritable = !!Critical.RequireWritable;
  }
  if (supported.healthy || Critical.RequireHealthy) {
    Fields.RequireHealthy = !!Critical.RequireHealthy;
  }
  return Fields;
}

export function StorageConditionCall(volume: VolumeLike, fields: ConditionFields): ConditionResult {
  const Payload: Record<string, unknown> = { MountPoint: volume.MountPoint };
  for (const Field of ['MinFreePercent', 'MinFreeGB'] as const) {
    const Raw = fields[Field];
    if (Raw === undefined) continue;
    const Text = String(Raw).trim();
    if (!Text) {
      Payload[Field] = null;
      continue;
    }
    const Limit = STORAGE_LIMITS[Field];
    const N = Number(Text);
    if (!Number.isInteger(N) || N < Limit.min || N > Limit.max) {
      return {
        error: `Minimum free space must be a whole number from ${Limit.min} to ${Limit.max}${
          Limit.unit === '%' ? '%' : ` ${Limit.unit}`
        }`,
      };
    }
    Payload[Field] = N;
  }
  for (const Field of ['RequireWritable', 'RequireHealthy'] as const) {
    if (fields[Field] !== undefined) Payload[Field] = !!fields[Field];
  }
  return { call: { channel: 'MarkClientStorageVolumeCritical', args: [Payload] } };
}

// --- Applications --------------------------------------------------------------

interface AppLike {
  Name: string;
  RequireResponding?: boolean;
  RequireForeground?: boolean;
}

export function AppMonitorCall(app: AppLike, monitor: boolean): ConditionCall {
  return monitor
    ? { channel: 'MarkClientApplicationCritical', args: [{ Name: app.Name }] }
    : { channel: 'RemoveClientApplicationCritical', args: [app.Name] };
}

/**
 * A monitored application's ticks. A condition this client cannot detect is
 * left out so its stored value survives: responding is on by default, and a
 * client that cannot detect hangs must not quietly switch it off.
 */
export function AppFields(
  app: AppLike,
  capabilities: { Responding?: boolean; Foreground?: boolean } | null | undefined
): ConditionFields {
  const Fields: ConditionFields = {};
  if (capabilities?.Responding) Fields.RequireResponding = app.RequireResponding !== false;
  if (capabilities?.Foreground) Fields.RequireForeground = !!app.RequireForeground;
  return Fields;
}

export function AppConditionCall(app: AppLike, fields: ConditionFields): ConditionCall {
  const Payload: Record<string, unknown> = { Name: app.Name };
  for (const Field of ['RequireResponding', 'RequireForeground'] as const) {
    if (typeof fields[Field] === 'boolean') Payload[Field] = fields[Field];
  }
  return { channel: 'MarkClientApplicationCritical', args: [Payload] };
}

// --- System checks (Usage, Power & Thermal) ------------------------------------

export type SystemCheckKey = 'cpu' | 'ram' | 'uptime' | 'power' | 'thermal';

/** The limits a first tick fills in (mirrors SYSTEM_CHECK_DEFAULTS on the server). */
export const SYSTEM_DEFAULTS = {
  MaxPercent: '90',
  SustainSeconds: '60',
  MaxDays: '1',
  MinBatteryPercent: '20',
  ChargingBelowPercent: '95',
  MaxCelsius: '85',
  MaxThermalState: 'fair',
} as const;

export const SYSTEM_LIMITS: Record<string, { min: number; max: number; unit: string }> = {
  MaxPercent: { min: 1, max: 100, unit: '%' },
  SustainSeconds: { min: 0, max: 3600, unit: 's' },
  MaxDays: { min: 1, max: 366, unit: 'days' },
  MinBatteryPercent: { min: 1, max: 100, unit: '%' },
  ChargingBelowPercent: { min: 1, max: 100, unit: '%' },
  MaxCelsius: { min: 1, max: 150, unit: '°C' },
};

export const THERMAL_STATE_OPTIONS = [
  { value: 'nominal', label: 'Normal' },
  { value: 'fair', label: 'Fair' },
  { value: 'serious', label: 'Serious' },
] as const;

const SYSTEM_FIELDS: Record<SystemCheckKey, string[]> = {
  cpu: ['MaxPercent', 'SustainSeconds'],
  ram: ['MaxPercent', 'SustainSeconds'],
  uptime: ['MaxDays'],
  power: ['RequireMains', 'MinBatteryPercent', 'ChargingBelowPercent'],
  thermal: ['MaxCelsius', 'MaxThermalState'],
};

const SYSTEM_LABELS: Record<string, string> = {
  MaxPercent: 'Maximum usage',
  SustainSeconds: 'Sustain time',
  MaxDays: 'Maximum uptime',
  MinBatteryPercent: 'Minimum battery',
  ChargingBelowPercent: 'Charging level',
  MaxCelsius: 'Maximum temperature',
};

export function SystemMonitorCall(key: SystemCheckKey, monitor: boolean): ConditionCall {
  return monitor
    ? { channel: 'MarkClientSystemCheck', args: [{ Key: key }] }
    : { channel: 'RemoveClientSystemCheck', args: [key] };
}

/**
 * A monitored check's fields, from what the server holds for it. Fields the
 * machine cannot be held to (named in `unsupported`, and not already set) are
 * left out, which leaves them as they are.
 */
export function SystemFields(
  key: SystemCheckKey,
  check: Record<string, unknown> | null | undefined,
  unsupported: readonly string[] = []
): ConditionFields {
  const Fields: ConditionFields = {};
  for (const Field of SYSTEM_FIELDS[key]) {
    const Value = check?.[Field];
    const Set = Field === 'RequireMains' ? !!Value : Value != null;
    if (unsupported.includes(Field) && !Set) continue;
    Fields[Field] = Field === 'RequireMains' ? !!Value : Value == null ? '' : String(Value);
  }
  return Fields;
}

export function SystemConditionCall(key: SystemCheckKey, fields: ConditionFields): ConditionResult {
  const Payload: Record<string, unknown> = { Key: key };
  for (const Field of SYSTEM_FIELDS[key]) {
    const Raw = fields[Field];
    if (Raw === undefined) continue;
    if (Field === 'RequireMains') {
      Payload.RequireMains = Raw === true;
      continue;
    }
    const Text = String(Raw).trim();
    if (Field === 'MaxThermalState') {
      if (Text && !THERMAL_STATE_OPTIONS.some((Option) => Option.value === Text)) {
        return { error: 'Choose a thermal state' };
      }
      Payload.MaxThermalState = Text || null;
      continue;
    }
    const Limit = SYSTEM_LIMITS[Field]!;
    if (!Text) {
      // The sustain time always applies; an emptied field keeps what is saved.
      if (Field !== 'SustainSeconds') Payload[Field] = null;
      continue;
    }
    const N = Number(Text);
    if (!Number.isInteger(N) || N < Limit.min || N > Limit.max) {
      return {
        error: `${SYSTEM_LABELS[Field]} must be a whole number from ${Limit.min} to ${Limit.max}${
          Limit.unit === '%' ? '%' : ` ${Limit.unit}`
        }`,
      };
    }
    Payload[Field] = N;
  }
  return { call: { channel: 'MarkClientSystemCheck', args: [Payload] } };
}
