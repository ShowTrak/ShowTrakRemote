// A real client's tabs, after the Status tab: what the desktop's view modal
// shows under Info, Variables, Wake on LAN and each hardware inventory.
//
// Hardware tabs read the live client object the server pushes, so they update
// with every heartbeat without polling. Info reads the full record (it carries
// the launch settings the push leaves out), Variables and Usage read their own
// rpc readers.
//
// In Edit mode, with client management allowed, each tab also offers what the
// desk's does: Info and Variables become editable, Wake on LAN adds and
// removes addresses, and every hardware card gains a Monitor toggle and an
// editable conditions table that saves as it changes (./client-editing). The
// read-only rendering stays the default, because it is what most phones see.

import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  type AudioEndpointView,
  type ClientDetail,
  type ClientVariableView,
  type ClientView,
  type ClientVitalsHistory,
  type GroupView,
  type NetworkInterfaceStatus,
  type ScriptView,
  type StorageVolumeView,
  type TagView,
} from '@showtrak/server-sdk';

import {
  AlarmCheck,
  AudioLevelText,
  AudioSubtitle,
  ClientStatusText,
  CollectorStateOf,
  DisplayBadge,
  DisplaySubtitle,
  DisplayTitle,
  FamilyAddresses,
  FormatCelsius,
  FormatDuration,
  FormatMemory,
  FormatSampleRate,
  FormatWhen,
  IsVersionAtLeast,
  NetworkHomeFamily,
  PlatformName,
  ResourceAlarmText,
  StorageSubtitle,
  StorageTitle,
  StorageUsage,
  TelemetryBadge,
  ThermalStateLabel,
  UptimeSeconds,
  UsbBadge,
  UsbIssueLines,
  UsbSubtitle,
  UsbTitle,
  type CollectorState,
  type ItemBadge,
  type SystemCheckKey,
} from '../../lib/entity-format';
import {
  BlockedRemedy,
  BlockedStatusWord,
  ConnectionText,
  KnowsConnection,
} from '../../lib/client-connection';
import { BuildMetricBuckets } from '../../lib/timeline';
import { ListCard, SectionLink } from '../../ui/components';
import { useCapabilities } from '../../state/hooks';
import { InfoRow } from '../../ui/detail';
import { FontSize, Radius, Spacing, useTheme } from '../../ui/theme';
import { ItemCard, Line, LoadGate, Message, MetricBars, SectionTitle, TagChips } from './parts';
import type { Loaded } from './data';
import {
  AppConditionCall,
  AppFields,
  AppMonitorCall,
  AudioBoundDefault,
  AudioConditionCall,
  AudioFields,
  AudioMonitorCall,
  AudioReadable,
  CanControlAudio,
  DEFAULT_MIN_FREE_PERCENT,
  DefaultMinFreeGB,
  DisplayConditionCall,
  DisplayFields,
  DisplayMonitorCall,
  NetworkConditionCall,
  NetworkDefaults,
  NetworkFields,
  NetworkMonitorCall,
  StorageConditionCall,
  StorageFields,
  StorageMonitorCall,
  SYSTEM_DEFAULTS,
  SystemConditionCall,
  SystemFields,
  SystemMonitorCall,
  THERMAL_STATE_OPTIONS,
  UsbConditionCall,
  UsbFields,
  UsbMonitorCall,
  type AudioCapabilitiesLike,
} from '../../lib/client-conditions';
import {
  AudioLevelControl,
  CardConditions,
  ClientActions,
  HasBridge,
  InfoEditLink,
  InfoEditor,
  MacAdder,
  MonitorToggle,
  RemoveMacButton,
  SendClientCall,
  SendClientResult,
  VariablesEditor,
  useClientEditing,
  type EditableRow,
} from './client-editing';

// --- Info --------------------------------------------------------------------

function Seconds(value: number): string {
  return value === 1 ? '1 second' : `${value} seconds`;
}

export function InfoTab({
  client,
  detail,
  groups,
  scripts,
  tags,
  onChanged,
}: {
  client: ClientView;
  detail: ClientDetail | null;
  groups: GroupView[];
  scripts: ScriptView[];
  tags: TagView[];
  /** Re-read the record after a save, so the list shows what was stored. */
  onChanged?: () => void;
}) {
  const Editing = useClientEditing();
  const { editMode } = useCapabilities();
  const [Open, SetOpen] = useState(false);
  const Integrated = !!client.Integrated;
  // The editor needs the full record to start from; without it (still loading,
  // or demo mode) there is nothing honest to edit.
  const CanEdit = Editing && !!detail && Object.keys(detail).length > 0 && HasBridge();

  if (CanEdit && Open) {
    return (
      <InfoEditor
        client={client}
        detail={detail!}
        groups={groups}
        scripts={scripts}
        onDone={(Saved) => {
          SetOpen(false);
          if (Saved) onChanged?.();
        }}
      />
    );
  }

  const Group = groups.find((Entry) => Entry.GroupID === client.GroupID);
  const ScriptId = detail?.RunOnLaunchScriptID;
  const Script = ScriptId ? scripts.find((Entry) => Entry.ID === ScriptId) : null;
  const Grace = detail?.OfflineGraceSeconds;

  return (
    <>
      {CanEdit ? <InfoEditLink onPress={() => SetOpen(true)} /> : null}
      <ListCard>
        <InfoRow label="Slug (API / OSC address)" value={client.Slug} />
        <InfoRow label="Nickname" value={client.Nickname || client.Hostname} />
        <InfoRow label="Hostname" value={client.Hostname} />
        <InfoRow label="Operating System" value={client.OperatingSystem} />
        <InfoRow label="Group" value={Group?.Title || 'No Group'} />
        <InfoRow label="IP" value={client.IP || 'Unknown IP'} />
        <InfoRow label="Client ID" value={client.UUID} />
        <InfoRow label="Client Version" value={client.VersionLabel} />
        <InfoRow label="Status" value={ClientStatusText(client, BlockedStatusWord(client))} />
        {/* Only from a server that says how the client is connected (3.38.0+). */}
        <InfoRow
          label="Connection"
          value={KnowsConnection(client) ? ConnectionText(client) : null}
        />
        <InfoRow label="To Put It Right" value={BlockedRemedy(client)} />
        {Integrated ? null : (
          <InfoRow
            label="Run on Launch"
            value={!ScriptId ? 'None' : Script?.Name || 'Unknown script'}
          />
        )}
        {!Integrated && ScriptId ? (
          <InfoRow label="Launch Delay" value={Seconds(detail?.RunOnLaunchDelaySeconds ?? 10)} />
        ) : null}
        <InfoRow
          label="Disconnect Grace Period"
          value={
            typeof Grace === 'number'
              ? Grace <= 0
                ? 'Offline immediately'
                : Seconds(Grace)
              : 'Use default'
          }
          last
        />
      </ListCard>

      <TagChips entity={client} tags={tags} />

      {/* Unadopt and Replace exist only in Edit mode, as on the desk. A real
          client only: an SDK client is not a machine a new one can replace. */}
      {editMode && !Integrated && HasBridge() ? <ClientActions client={client} /> : null}
    </>
  );
}

// --- Variables ---------------------------------------------------------------

export function VariablesTab({
  uuid,
  loaded,
}: {
  uuid: string;
  loaded: Loaded<ClientVariableView[]>;
}) {
  const Editing = useClientEditing();
  const [Open, SetOpen] = useState(false);
  return (
    <LoadGate loaded={loaded} what="variable list">
      {(Variables) =>
        Editing && Open && Variables.length ? (
          <VariablesEditor
            uuid={uuid}
            variables={Variables}
            onDone={(Saved) => {
              SetOpen(false);
              if (Saved) void loaded.refresh();
            }}
          />
        ) : !Variables.length ? (
          <Message
            title="No variables"
            body="No variables are defined. Create them in the Variable Manager."
          />
        ) : (
          <>
            {Editing && HasBridge() ? (
              <SectionTitle right={<SectionLink label="Edit" onPress={() => SetOpen(true)} />}>
                Values for this client
              </SectionTitle>
            ) : null}
            <ListCard>
              {Variables.map((Variable, Index) => (
                <InfoRow
                  key={Variable.VariableID}
                  label={Variable.EnvironmentKey}
                  value={`${Variable.Value ?? Variable.DefaultValue}\n${
                    Variable.Value != null
                      ? 'Set for this client'
                      : Variable.DefaultValue
                        ? 'Default value'
                        : 'Not set'
                  }`}
                  last={Index === Variables.length - 1}
                />
              ))}
            </ListCard>
          </>
        )
      }
    </LoadGate>
  );
}

// --- Wake on LAN -------------------------------------------------------------

function NormaliseMac(mac: string | null | undefined): string {
  return String(mac || '')
    .toUpperCase()
    .replace(/-/g, ':');
}

export function WolTab({ client }: { client: ClientView }) {
  const T = useTheme();
  const Editing = useClientEditing() && HasBridge();
  const List = client.MacAddresses || [];
  const Active = NormaliseMac(client.MacAddress);
  return (
    <>
      <SectionTitle>MAC addresses</SectionTitle>
      {!List.length ? (
        <Message title="No MAC addresses on record." />
      ) : (
        <ListCard>
          {List.map((Entry, Index) => {
            const Mac = NormaliseMac(Entry.MacAddress);
            const Tag = Mac === Active ? 'Active' : Entry.Source === 'Manual' ? 'Manual' : null;
            return (
              <View
                key={Mac}
                style={[
                  Styles.MacRow,
                  Index < List.length - 1 && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: T.Border,
                  },
                ]}
              >
                <View style={Styles.MacText}>
                  <Text style={[Styles.Mono, { color: T.Text }]} selectable>
                    {Mac}
                  </Text>
                  {Entry.InterfaceName ? (
                    <Text style={[Styles.Small, { color: T.TextMuted }]}>
                      {Entry.InterfaceName}
                    </Text>
                  ) : null}
                </View>
                {Tag ? (
                  <Text
                    style={[
                      Styles.MacTag,
                      Tag === 'Active'
                        ? { color: T.AccentText, backgroundColor: T.Accent }
                        : { color: T.TextMuted, borderColor: T.Border, borderWidth: 1 },
                    ]}
                  >
                    {Tag}
                  </Text>
                ) : null}
                {Editing ? <RemoveMacButton uuid={client.UUID} mac={Mac} /> : null}
              </View>
            );
          })}
        </ListCard>
      )}
      {Editing ? <MacAdder client={client} /> : null}
    </>
  );
}

// --- USB ---------------------------------------------------------------------

export function UsbTab({ client }: { client: ClientView }) {
  const Editing = useClientEditing() && HasBridge();
  const Devices = client.USBDeviceList || [];
  const Shown = client.Online
    ? Devices
    : Devices.filter((Device) => Device.IsCritical || Device.IsCriticalByName);
  const Capabilities = client.USBCapabilities;
  return (
    <>
      <SectionTitle>Connected USB devices</SectionTitle>
      {!client.Online ? (
        <Message
          title="Client Offline"
          body="USB devices are reported while the client is connected."
        />
      ) : !Devices.length ? (
        <Message
          title="No USB Devices Connected"
          body="Devices that do not comply with WebUSB 1.3 cannot be displayed."
        />
      ) : null}
      {Shown.map((Device, Index) => {
        const Critical = Device.Critical;
        const ByName = !!Device.IsCriticalByName;
        const Issues = Device.Issues || [];
        const Has = (Kind: string) => Issues.some((Issue) => Issue.Kind === Kind);
        return (
          <ItemCard
            key={`${Device.SerialNumber || Device.NameKey || UsbTitle(Device)}:${Index}`}
            title={UsbTitle(Device)}
            subtitle={UsbSubtitle(Device)}
            badge={UsbBadge(Device)}
            issues={[
              ...UsbIssueLines(Device),
              ...(ByName
                ? [
                    `ShowTrak can only monitor this device by name (expects ${Device.Quantity ?? 1}), so identical devices can't be told apart.`,
                  ]
                : []),
            ]}
          >
            {(Device.IsCritical || ByName) && Critical ? (
              <CardConditions
                editing={Editing}
                fields={UsbFields(Device, !!Capabilities?.DeviceState)}
                onCommit={(Fields) => SendClientCall(client.UUID, UsbConditionCall(Device, Fields))}
                rows={[
                  {
                    label: 'Connected',
                    locked: true,
                    value: ByName
                      ? `${Device.ConnectedCount ?? 0} of ${Device.Quantity ?? 1}`
                      : Device.IsConnected === false
                        ? 'No'
                        : 'Yes',
                    active: true,
                    failing: Has('missing'),
                  },
                  {
                    label: ByName ? 'Ports' : 'Port',
                    field: 'CheckLocation',
                    value: Critical.Location || Device.Location || '-',
                    active: Critical.Location !== null,
                    failing: Has('location'),
                    unsupported: Critical.Location === null && !Device.Location,
                  },
                  {
                    label: 'Firmware version',
                    field: 'CheckFirmware',
                    value: Critical.FirmwareVersion || Device.FirmwareVersion || '-',
                    active: Critical.FirmwareVersion !== null,
                    failing: Has('firmware'),
                    unsupported: Critical.FirmwareVersion === null && !Device.FirmwareVersion,
                  },
                  {
                    label: 'Device error',
                    field: 'RequireNoError',
                    value:
                      Device.IsConnected !== false && Device.DeviceState
                        ? Device.DeviceState.ErrorCode
                          ? `Code ${Device.DeviceState.ErrorCode}`
                          : 'None'
                        : '-',
                    active: !!(Capabilities?.DeviceState && Critical.RequireNoError),
                    failing: Has('device_error'),
                    unsupported: !Capabilities?.DeviceState,
                  },
                ]}
              />
            ) : null}
            {Editing ? (
              <MonitorToggle
                monitored={!!(Device.IsCritical || ByName)}
                what="this USB device"
                onToggle={(Next) => SendClientCall(client.UUID, UsbMonitorCall(Device, Next))}
              />
            ) : null}
          </ItemCard>
        );
      })}
    </>
  );
}

// --- Storage -----------------------------------------------------------------

function CollectorMessage({
  state,
  client,
  platform,
  message,
  noun,
  what,
  minVersion,
}: {
  state: CollectorState;
  client: ClientView;
  platform?: string | null;
  message?: string | null;
  noun: string;
  what: string;
  minVersion: string;
}) {
  const Version = client.Version ? ` (this client runs ${client.Version})` : '';
  switch (state) {
    case 'outdated':
      return (
        <Message
          title={`${noun} Unsupported`}
          body={`Monitoring ${what} needs ShowTrak Client ${minVersion} or later${Version}. Update the client to monitor it.`}
        />
      );
    case 'waiting':
      return (
        <Message
          title={`Waiting for ${noun}`}
          body={`This client has not reported its ${what} yet.`}
        />
      );
    case 'offline':
      return (
        <Message
          title="Client Offline"
          body={`${noun} are reported while the client is connected.`}
        />
      );
    case 'unsupported':
      return (
        <Message
          title={`${noun} Not Available`}
          body={
            message ||
            `Monitoring ${what} is not available on ${PlatformName(platform, client.OperatingSystem)}.`
          }
        />
      );
    case 'error':
      return (
        <Message
          title={`${noun} Warning`}
          body={message || `The client failed to read its ${what}.`}
          danger
        />
      );
    default:
      return null;
  }
}

function UsageBar({ percent, low }: { percent: number; low: boolean }) {
  const T = useTheme();
  return (
    <View style={[Styles.Bar, { backgroundColor: T.Track }]}>
      <View
        style={[
          Styles.BarFill,
          { width: `${percent}%`, backgroundColor: low ? T.Status.DEGRADED : T.Accent },
        ]}
      />
    </View>
  );
}

export function StorageTab({ client }: { client: ClientView }) {
  const Status = client.StorageStatus;
  const State = CollectorStateOf(client, Status, [3, 28, 0], true);
  const Volumes = Status?.Volumes || [];
  return (
    <>
      <SectionTitle>Volumes</SectionTitle>
      <CollectorMessage
        state={State}
        client={client}
        platform={Status?.Status?.Platform}
        message={Status?.Status?.Message}
        noun="Storage"
        what="storage"
        minVersion="3.28.0"
      />
      {State === 'outdated' ? null : State === 'ok' && !Volumes.length ? (
        <Message title="No Volumes" body="This client reports no mounted volumes." />
      ) : (
        Volumes.map((Volume) => (
          <VolumeCard key={Volume.MountPoint} volume={Volume} uuid={client.UUID} />
        ))
      )}
    </>
  );
}

function VolumeCard({ volume, uuid }: { volume: StorageVolumeView; uuid: string }) {
  const T = useTheme();
  const Editing = useClientEditing() && HasBridge();
  const Usage = StorageUsage(volume);
  const Critical = volume.Critical;
  const Has = (Kind: string) => volume.Issues.some((Issue) => Issue.Kind === Kind);
  const Mounted = volume.IsConnected;
  return (
    <ItemCard
      title={StorageTitle(volume)}
      subtitle={StorageSubtitle(volume)}
      badge={TelemetryBadge(volume, 'Alarm')}
      issues={volume.Issues.map((Issue) => Issue.Message)}
    >
      {Usage ? (
        <View style={Styles.UsageBlock}>
          <UsageBar percent={Usage.usedPercent} low={Usage.low} />
          <Text style={[Styles.Small, { color: T.TextMuted }]}>{Usage.text}</Text>
        </View>
      ) : null}
      {volume.IsCritical && Critical ? (
        <CardConditions
          editing={Editing}
          fields={StorageFields(volume, {
            writable: !Mounted || volume.ReadOnly !== null,
            healthy: !Mounted || volume.Health !== null,
          })}
          onCommit={(Fields) => SendClientResult(uuid, StorageConditionCall(volume, Fields))}
          rows={[
            {
              label: 'Mounted',
              locked: true,
              value: Mounted ? 'Yes' : 'No',
              active: true,
              failing: Has('missing'),
            },
            {
              // The two limits differ only by unit, which the row must say:
              // unticked, there is no input to carry it.
              label: 'Minimum free space (%)',
              field: 'MinFreePercent',
              input: { kind: 'number', unit: '%', fallback: DEFAULT_MIN_FREE_PERCENT },
              value: Critical.MinFreePercent != null ? `${Critical.MinFreePercent}%` : '-',
              active: Critical.MinFreePercent != null,
              failing: Has('free_percent'),
            },
            {
              label: 'Minimum free space (GB)',
              field: 'MinFreeGB',
              input: { kind: 'number', unit: 'GB', fallback: DefaultMinFreeGB(volume) },
              value: Critical.MinFreeGB != null ? `${Critical.MinFreeGB} GB` : '-',
              active: Critical.MinFreeGB != null,
              failing: Has('free_space'),
            },
            {
              label: 'Is writable',
              field: 'RequireWritable',
              value: !Mounted ? '-' : volume.ReadOnly ? 'No (read-only)' : 'Yes',
              active: Critical.RequireWritable,
              failing: Has('read_only'),
              unsupported: Mounted && volume.ReadOnly === null && !Critical.RequireWritable,
            },
            {
              label: 'Is healthy',
              field: 'RequireHealthy',
              value: !Mounted
                ? '-'
                : volume.Health === 'ok'
                  ? 'Yes'
                  : volume.Health === 'warning'
                    ? 'Needs repair'
                    : volume.Health === 'failing'
                      ? 'Failing'
                      : '-',
              active: Critical.RequireHealthy,
              failing: Has('health'),
              unsupported: Mounted && volume.Health === null && !Critical.RequireHealthy,
            },
          ]}
        />
      ) : null}
      {Editing ? (
        <MonitorToggle
          monitored={!!volume.IsCritical}
          what="this volume"
          onToggle={(Next) => SendClientCall(uuid, StorageMonitorCall(volume, Next))}
        />
      ) : null}
    </ItemCard>
  );
}

// --- Video -------------------------------------------------------------------

export function VideoTab({ client }: { client: ClientView }) {
  const T = useTheme();
  const Editing = useClientEditing() && HasBridge();
  const Displays = client.DisplayList || [];
  if (client.Version && !IsVersionAtLeast(client.Version, [3, 8, 0])) {
    return (
      <Message
        title="Display Monitoring Unavailable"
        body="Display monitoring is only available in ShowTrak Client 3.8.0 and above."
      />
    );
  }
  const Shown = client.Online ? Displays : Displays.filter((Display) => Display.IsCritical);
  return (
    <>
      <SectionTitle>Displays</SectionTitle>
      {!client.Online ? (
        <Message
          title="Client Offline"
          body="Displays are reported while the client is connected."
        />
      ) : !Displays.length ? (
        <Message
          title="No Displays Detected"
          body="This client has not reported any connected displays."
        />
      ) : null}
      {Shown.map((Display, Index) => {
        const Critical = Display.Critical;
        const Connected = Display.IsConnected !== false;
        const Has = (Kind: string) => (Display.Issues || []).some((Issue) => Issue.Kind === Kind);
        const Live = <V,>(Value: V | null | undefined, Format: (V: V) => string) =>
          Connected && Value != null ? Format(Value) : '-';
        const Scale = Display.ScaleFactor || 1;
        // A condition can be captured only from a connected display that reports
        // it; one already set can always be cleared.
        const Capturable = (Live: unknown, Set: boolean) => !Set && !(Connected && Live != null);
        return (
          <ItemCard
            key={`${Display.DisplayID || Index}`}
            title={DisplayTitle(Display)}
            subtitle={DisplaySubtitle(Display)}
            badge={DisplayBadge(Display)}
            extra={Connected && Display.Primary ? 'Primary' : null}
            issues={(Display.Issues || []).map((Issue) => Issue.Message)}
            leading={
              Connected && Display.ScreenNumber ? (
                <View style={[Styles.Screen, { borderColor: T.Border }]}>
                  <Text style={[Styles.ScreenNumber, { color: T.Text }]}>
                    {Display.ScreenNumber}
                  </Text>
                </View>
              ) : null
            }
          >
            {Display.IsCritical && Critical ? (
              <CardConditions
                editing={Editing}
                fields={DisplayFields(Display)}
                onCommit={(Fields) =>
                  SendClientCall(client.UUID, DisplayConditionCall(Display, Fields))
                }
                rows={[
                  {
                    label: 'Connected',
                    locked: true,
                    value: Connected ? 'Yes' : 'No',
                    active: true,
                    failing: Has('missing'),
                  },
                  {
                    label: 'Resolution',
                    value:
                      Critical.Width != null
                        ? `${Critical.Width} × ${Critical.Height}`
                        : Live(
                            Display.Width,
                            (Width) =>
                              `${Math.round(Width * Scale)} × ${Math.round((Display.Height || 0) * Scale)}`
                          ),
                    active: Critical.Width !== null,
                    failing: Has('resolution'),
                    field: 'CheckResolution',
                    unsupported: Capturable(Display.Width, Critical.Width !== null),
                  },
                  {
                    label: 'Refresh rate',
                    value:
                      Critical.RefreshRate != null
                        ? `${Math.round(Critical.RefreshRate)} Hz`
                        : Live(Display.RefreshRate, (Rate) => `${Math.round(Rate)} Hz`),
                    active: Critical.RefreshRate !== null,
                    failing: Has('refresh_rate'),
                    field: 'CheckRefreshRate',
                    unsupported: Capturable(Display.RefreshRate, Critical.RefreshRate !== null),
                  },
                  {
                    label: 'Scaling',
                    value:
                      Critical.ScaleFactor != null
                        ? `${Math.round(Critical.ScaleFactor * 100)}%`
                        : Live(Display.ScaleFactor, (Value) => `${Math.round(Value * 100)}%`),
                    active: Critical.ScaleFactor !== null,
                    failing: Has('scale'),
                    field: 'CheckScale',
                    unsupported: Capturable(Display.ScaleFactor, Critical.ScaleFactor !== null),
                  },
                  {
                    label: 'Rotation',
                    value:
                      Critical.Rotation != null
                        ? `${Critical.Rotation}°`
                        : Live(Display.Rotation, (Value) => `${Value}°`),
                    active: Critical.Rotation !== null,
                    failing: Has('rotation'),
                    field: 'CheckRotation',
                    unsupported: Capturable(Display.Rotation, Critical.Rotation !== null),
                  },
                  {
                    label: 'Is primary display',
                    value: Connected ? (Display.Primary ? 'Yes' : 'No') : '-',
                    active: Critical.RequirePrimary,
                    failing: Has('primary'),
                    field: 'RequirePrimary',
                    unsupported: Capturable(
                      typeof Display.Primary === 'boolean' ? Display.Primary : null,
                      !!Critical.RequirePrimary
                    ),
                  },
                  {
                    label: 'Position',
                    value:
                      Critical.PositionX != null
                        ? `${Critical.PositionX}, ${Critical.PositionY}`
                        : Live(Display.Bounds, (Bounds) => `${Bounds.x}, ${Bounds.y}`),
                    active: Critical.PositionX !== null,
                    failing: Has('position'),
                    field: 'CheckPosition',
                    unsupported: Capturable(Display.Bounds, Critical.PositionX !== null),
                  },
                ]}
              />
            ) : null}
            {Editing && Display.DisplayID ? (
              <MonitorToggle
                monitored={!!Display.IsCritical}
                what="this display"
                onToggle={(Next) => SendClientCall(client.UUID, DisplayMonitorCall(Display, Next))}
              />
            ) : null}
          </ItemCard>
        );
      })}
    </>
  );
}

// --- Audio -------------------------------------------------------------------

export function AudioTab({ client }: { client: ClientView }) {
  return (
    <>
      <AudioSection client={client} direction="input" />
      <AudioSection client={client} direction="output" />
    </>
  );
}

function AudioSection({
  client,
  direction,
}: {
  client: ClientView;
  direction: 'input' | 'output';
}) {
  const View_ = client.AudioDevices;
  const Title = direction === 'input' ? 'Audio Inputs' : 'Audio Outputs';
  const Dirs = `${direction}s`;
  const State = CollectorStateOf(client, View_, [3, 21, 0]);
  const Endpoints = (View_?.Endpoints || []).filter((Entry) => Entry.Direction === direction);
  const Version = client.Version ? ` (this client runs ${client.Version})` : '';
  const Status = View_?.Status;

  const Note =
    State === 'outdated' ? (
      <Message
        title={`${Title} Unsupported`}
        body={`Audio monitoring needs ShowTrak Client 3.21.0 or later${Version}. Update the client to monitor and control its audio ${Dirs}.`}
      />
    ) : State === 'waiting' ? (
      <Message
        title={`Waiting for ${Title}`}
        body={`This client has not reported its audio ${Dirs} yet.`}
      />
    ) : State === 'offline' ? (
      <Message
        title="Client Offline"
        body={`Audio ${Dirs} are reported while the client is connected.`}
      />
    ) : State === 'unsupported' ? (
      <Message
        title={`${Title} Not Available`}
        body={
          Status?.Message ||
          `Audio ${direction} monitoring is not available on ${PlatformName(Status?.Platform, client.OperatingSystem)}.`
        }
      />
    ) : State === 'error' ? (
      <Message
        title={`${Title} Warning`}
        body={Status?.Message || `The client failed to read its audio ${Dirs}.`}
        danger
      />
    ) : null;

  const ShowList = State === 'ok' || State === 'error' || State === 'offline';
  return (
    <>
      <SectionTitle>{Title}</SectionTitle>
      {Note}
      {ShowList && State === 'ok' && !Endpoints.length ? (
        <Message title={`No ${Title}`} body={`This client reports no audio ${direction}s.`} />
      ) : null}
      {ShowList
        ? Endpoints.map((Endpoint) => (
            <EndpointCard
              key={Endpoint.EndpointID}
              endpoint={Endpoint}
              uuid={client.UUID}
              capabilities={(View_?.Capabilities as AudioCapabilitiesLike | null) ?? null}
            />
          ))
        : null}
    </>
  );
}

function EndpointCard({
  endpoint,
  uuid,
  capabilities,
}: {
  endpoint: AudioEndpointView;
  uuid: string;
  capabilities: AudioCapabilitiesLike | null;
}) {
  const T = useTheme();
  const Editing = useClientEditing() && HasBridge();
  // Level and mute are a script-class action: Show mode allows them, and this
  // device's remote script permission (off by default) decides. Offered only
  // where the platform can change this endpoint (the desk's rule).
  const { remoteScripts: MayControl } = useCapabilities();
  const CanVolume = MayControl && HasBridge() && CanControlAudio(endpoint, capabilities, 'Volume');
  const CanMute = MayControl && HasBridge() && CanControlAudio(endpoint, capabilities, 'Mute');
  const Critical = endpoint.Critical;
  const Has = (Kind: string) => endpoint.Issues.some((Issue) => Issue.Kind === Kind);
  const Connected = endpoint.IsConnected;
  const Level = AudioLevelText(endpoint);
  const Volume = endpoint.Volume;
  return (
    <ItemCard
      title={endpoint.Name || 'Audio Device'}
      subtitle={AudioSubtitle(endpoint)}
      badge={TelemetryBadge(endpoint, 'Changed')}
      extra={endpoint.IsDefault ? 'Default' : null}
      issues={endpoint.Issues.map((Issue) => Issue.Message)}
    >
      {(CanVolume && endpoint.Volume != null) || (CanMute && endpoint.Muted != null) ? (
        <AudioLevelControl
          uuid={uuid}
          endpointId={endpoint.EndpointID}
          volume={endpoint.Volume}
          muted={endpoint.Muted}
          canVolume={CanVolume}
          canMute={CanMute}
        />
      ) : Connected && Level ? (
        <View style={Styles.Level}>
          <MaterialCommunityIcons
            name={endpoint.Muted ? 'volume-mute' : 'volume-high'}
            size={16}
            color={endpoint.Muted ? T.Status.DEGRADED : T.TextMuted}
          />
          {Volume != null ? (
            <View style={Styles.LevelBar}>
              <UsageBar percent={Volume} low={false} />
            </View>
          ) : null}
          <Text style={[Styles.Small, { color: T.TextMuted }]}>{Level}</Text>
        </View>
      ) : null}
      {endpoint.IsCritical && Critical ? (
        <CardConditions
          editing={Editing}
          fields={AudioFields(endpoint)}
          onCommit={(Fields) => SendClientResult(uuid, AudioConditionCall(endpoint, Fields))}
          rows={[
            {
              label: `Is default ${endpoint.Direction}`,
              field: 'RequireDefault',
              unsupported: !capabilities?.DefaultDevice && !Critical.RequireDefault,
              value: Connected ? (endpoint.IsDefault ? 'Yes' : 'No') : '-',
              active: Critical.RequireDefault,
              failing: Has('not_default'),
            },
            {
              label: 'Channels',
              value:
                Critical.Channels != null
                  ? String(Critical.Channels)
                  : endpoint.Channels != null
                    ? String(endpoint.Channels)
                    : '-',
              active: Critical.Channels !== null,
              failing: Has('channels'),
              field: 'CheckChannels',
              unsupported: !capabilities?.Channels && Critical.Channels === null,
            },
            {
              label: 'Sample rate',
              value: FormatSampleRate(Critical.SampleRate ?? endpoint.SampleRate) || '-',
              active: Critical.SampleRate !== null,
              failing: Has('sample_rate'),
              field: 'CheckSampleRate',
              unsupported: !capabilities?.SampleRate && Critical.SampleRate === null,
            },
            {
              label: 'Is muted',
              value: endpoint.Muted == null ? '-' : endpoint.Muted ? 'Yes' : 'No',
              active: Critical.RequireUnmuted,
              failing: Has('muted'),
              field: 'RequireUnmuted',
              unsupported:
                !AudioReadable(endpoint, capabilities, 'Mute') && !Critical.RequireUnmuted,
            },
            {
              label: 'Minimum level',
              value:
                Critical.MinVolume != null
                  ? `≥ ${Critical.MinVolume}%`
                  : Volume != null
                    ? `${Volume}%`
                    : '-',
              active: Critical.MinVolume !== null,
              field: 'MinVolume',
              input: {
                kind: 'number',
                unit: '%',
                fallback: AudioBoundDefault(endpoint, 'MinVolume'),
              },
              unsupported:
                !AudioReadable(endpoint, capabilities, 'Volume') && Critical.MinVolume === null,
              failing:
                Has('volume') &&
                Volume != null &&
                Critical.MinVolume != null &&
                Volume < Critical.MinVolume,
            },
            {
              label: 'Maximum level',
              value:
                Critical.MaxVolume != null
                  ? `≤ ${Critical.MaxVolume}%`
                  : Volume != null
                    ? `${Volume}%`
                    : '-',
              active: Critical.MaxVolume !== null,
              field: 'MaxVolume',
              input: {
                kind: 'number',
                unit: '%',
                fallback: AudioBoundDefault(endpoint, 'MaxVolume'),
              },
              unsupported:
                !AudioReadable(endpoint, capabilities, 'Volume') && Critical.MaxVolume === null,
              failing:
                Has('volume') &&
                Volume != null &&
                Critical.MaxVolume != null &&
                Volume > Critical.MaxVolume,
            },
          ]}
        />
      ) : null}
      {Editing ? (
        <MonitorToggle
          monitored={!!endpoint.IsCritical}
          what="this audio device"
          onToggle={(Next) => SendClientCall(uuid, AudioMonitorCall(endpoint, Next))}
        />
      ) : null}
    </ItemCard>
  );
}

// --- Network -----------------------------------------------------------------

export function NetworkTab({ client }: { client: ClientView }) {
  return (
    <>
      <NetworkSection client={client} family="IPv4" />
      <NetworkSection client={client} family="IPv6" />
    </>
  );
}

function NetworkSection({ client, family }: { client: ClientView; family: 'IPv4' | 'IPv6' }) {
  const Status = client.NetworkStatus;
  const Interfaces = (Status?.Interfaces || []).filter(
    (Item) => NetworkHomeFamily(Item) === family || FamilyAddresses(Item, family).length > 0
  );
  const Waiting = client.Online && Status?.SampledAt == null;
  return (
    <>
      <SectionTitle>{`${family} interfaces`}</SectionTitle>
      {!client.Online ? (
        <Message
          title="Client Offline"
          body="Network interfaces are reported while the client is connected."
        />
      ) : Waiting ? (
        <Message
          title={`Waiting for ${family} Interfaces`}
          body="This client has not reported its network interfaces yet."
        />
      ) : !Interfaces.length ? (
        <Message
          title={`No ${family} Interfaces`}
          body={`This client reports no ${family} addresses.`}
        />
      ) : null}
      {Interfaces.map((Item) => (
        <InterfaceCard
          key={`${family}:${Item.Name}`}
          item={Item}
          family={family}
          router={!!Status?.Capabilities?.Router}
          uuid={client.UUID}
        />
      ))}
    </>
  );
}

function InterfaceCard({
  item,
  family,
  router,
  uuid,
}: {
  item: NetworkInterfaceStatus;
  family: 'IPv4' | 'IPv6';
  router: boolean;
  uuid: string;
}) {
  const T = useTheme();
  const Editing = useClientEditing() && HasBridge();
  const Home = NetworkHomeFamily(item) === family;
  const Addresses = FamilyAddresses(item, family);
  const Connected = item.IsConnected;
  const Title = !Connected
    ? item.Missing
      ? 'Not Connected'
      : 'Not Reported'
    : Addresses[0]?.address || `No ${family} Address`;
  const Netmask = Connected ? Addresses.find((Address) => Address.netmask)?.netmask : null;
  const Subtitle = [
    item.Name,
    Netmask,
    family === 'IPv4' && Connected && router
      ? item.Gateway
        ? `Router ${item.Gateway}`
        : 'No router'
      : null,
    item.MAC,
  ]
    .filter(Boolean)
    .join(' · ');
  const Badge: ItemBadge | null =
    item.Internal && !item.IsCritical
      ? { label: 'Internal', tone: 'plain', icon: 'help-circle-outline' }
      : Home
        ? TelemetryBadge(item, 'Changed')
        : null;
  const Critical = item.Critical;
  const Has = (Kind: string) => item.Issues.some((Issue) => Issue.Kind === Kind);
  const Primary =
    Addresses.find((Address) => !/^fe[89ab][0-9a-f]:/i.test(Address.address)) || Addresses[0];
  // What ticking an empty condition fills in: what the interface reports now.
  const Defaults = NetworkDefaults(Connected ? Primary : null, Connected ? item.Gateway : null);

  return (
    <ItemCard
      title={Title}
      subtitle={Subtitle}
      badge={Badge}
      issues={Home ? item.Issues.map((Issue) => Issue.Message) : []}
    >
      {Addresses.slice(1).map((Address) => (
        <Text
          key={Address.address}
          style={[Styles.Mono, Styles.Small, { color: T.TextMuted }]}
          selectable
        >
          {Address.address}
        </Text>
      ))}
      {Home && item.IsCritical && Critical ? (
        <CardConditions
          editing={Editing}
          fields={NetworkFields(item)}
          onCommit={(Fields) => SendClientResult(uuid, NetworkConditionCall(item, Fields))}
          rows={[
            {
              label: 'Present',
              locked: true,
              value: Connected ? 'Yes' : 'No',
              active: true,
              failing: Has('missing'),
            },
            {
              label: 'IP address',
              value: Critical.Address || Primary?.address || '-',
              active: !!Critical.Address,
              failing: Has('address'),
              field: 'Address',
              input: { kind: 'address', fallback: Defaults.Address },
            },
            {
              label: 'IP range',
              value:
                Critical.RangeStart && Critical.RangeEnd
                  ? `${Critical.RangeStart} – ${Critical.RangeEnd}`
                  : Primary?.address || '-',
              active: !!(Critical.RangeStart && Critical.RangeEnd),
              failing: Has('range'),
              field: 'Range',
              input: { kind: 'range', fallback: Defaults.Range },
            },
            {
              label: 'Subnet mask',
              value: Critical.Netmask || Primary?.netmask || '-',
              active: !!Critical.Netmask,
              failing: Has('netmask'),
              field: 'Netmask',
              input: { kind: 'address', fallback: Defaults.Netmask },
            },
            {
              label: 'Router',
              value: Critical.Gateway || item.Gateway || '-',
              active: !!Critical.Gateway,
              failing: Has('gateway'),
              field: 'Gateway',
              input: { kind: 'address', fallback: Defaults.Gateway },
              unsupported: !router && !Critical.Gateway,
            },
          ]}
        />
      ) : null}
      {/* An interface is watched from its home family's list only, as on the
          desk, so the same toggle never appears twice. */}
      {Editing && Home ? (
        <MonitorToggle
          monitored={!!item.IsCritical}
          what={`interface ${item.Name}`}
          onToggle={(Next) => SendClientCall(uuid, NetworkMonitorCall(item, family, Next))}
        />
      ) : null}
    </ItemCard>
  );
}

// --- Applications ------------------------------------------------------------

export function AppsTab({ client }: { client: ClientView }) {
  const Editing = useClientEditing() && HasBridge();
  const Apps = (client as ClientDetail).RunningApplications;
  const State = Apps?.Status?.State;
  const Items = Apps?.Items || [];
  const Foreground = Apps?.Capabilities?.Foreground && Apps.Foreground ? Apps.Foreground : null;
  return (
    <>
      <SectionTitle>Running applications</SectionTitle>
      {State === 'permission_denied' || State === 'error' ? (
        <Message
          title="Application Monitoring Warning"
          body={
            Apps?.Status?.Message ||
            'The client cannot collect running applications because system permission was denied.'
          }
          danger
        />
      ) : null}
      {!Items.length ? (
        <Message
          title="No applications reported"
          body="The client has not sent an application snapshot yet."
        />
      ) : null}
      {Items.map((Item, Index) => {
        const Running = Item.IsRunning !== false;
        const Issues: string[] = [];
        if (Item.IsCritical) {
          if (!Running) Issues.push('Not running');
          else {
            if (Item.RequireResponding !== false && Item.Responding === false)
              Issues.push('Not responding');
            if (Item.RequireForeground && Foreground && !Item.IsForeground) {
              Issues.push(`Not in the foreground (${Foreground} is)`);
            }
          }
        }
        const Subtitle = !Running
          ? 'Not running'
          : [
              'Running',
              Item.Count > 1 ? `${Item.Count} instances` : null,
              Item.Responding === false ? 'Not responding' : null,
              Item.IsForeground ? 'In foreground' : null,
            ]
              .filter(Boolean)
              .join(' · ');
        const Badge: ItemBadge = !Item.IsCritical
          ? { label: 'Not monitored', tone: 'plain', icon: 'check-circle-outline' }
          : !Running
            ? { label: 'Not Running', tone: 'bad', icon: 'close-circle-outline' }
            : Issues.length
              ? { label: 'Issue', tone: 'bad', icon: 'alert-outline' }
              : { label: 'Monitored', tone: 'monitored', icon: 'check-circle-outline' };
        const Caps = Apps?.Capabilities;
        return (
          <ItemCard
            key={`${Item.Key || Item.Name}:${Index}`}
            title={Item.Name || 'Unknown Application'}
            subtitle={Subtitle}
            badge={Badge}
            issues={Running ? Issues : []}
          >
            {Item.IsCritical ? (
              <CardConditions
                editing={Editing}
                fields={AppFields(Item, Caps)}
                onCommit={(Fields) => SendClientCall(client.UUID, AppConditionCall(Item, Fields))}
                rows={[
                  {
                    label: 'Is running',
                    locked: true,
                    value: Running ? 'Yes' : 'No',
                    active: true,
                    failing: !Running,
                  },
                  {
                    label: 'Is responding',
                    value:
                      Running && Item.Responding != null ? (Item.Responding ? 'Yes' : 'No') : '-',
                    active: Item.RequireResponding !== false,
                    field: 'RequireResponding',
                    failing: Issues.includes('Not responding'),
                    unsupported: !Caps?.Responding,
                  },
                  {
                    label: 'Is in foreground',
                    value: Running && Foreground ? (Item.IsForeground ? 'Yes' : 'No') : '-',
                    active: !!Item.RequireForeground,
                    field: 'RequireForeground',
                    failing: Issues.some((Issue) => Issue.startsWith('Not in the foreground')),
                    unsupported: !Caps?.Foreground,
                  },
                ]}
              />
            ) : null}
            {Editing && Item.Name ? (
              <MonitorToggle
                monitored={!!Item.IsCritical}
                what={Item.Name}
                onToggle={(Next) => SendClientCall(client.UUID, AppMonitorCall(Item, Next))}
              />
            ) : null}
          </ItemCard>
        );
      })}
    </>
  );
}

// --- Usage -------------------------------------------------------------------

function CheckAlarms(client: ClientView, key: SystemCheckKey) {
  if (!client.Online) return [];
  return (client.ResourceAlarms || []).filter((Alarm) => AlarmCheck(Alarm.Key) === key);
}

function CheckBadge(monitored: boolean, alarmed: boolean): ItemBadge {
  if (!monitored) return { label: 'Not monitored', tone: 'plain', icon: 'check-circle-outline' };
  if (alarmed) return { label: 'Alarm', tone: 'bad', icon: 'alert-outline' };
  return { label: 'Monitored', tone: 'monitored', icon: 'check-circle-outline' };
}

export function UsageTab({
  client,
  vitals,
}: {
  client: ClientView;
  vitals: Loaded<ClientVitalsHistory>;
}) {
  const Editing = useClientEditing() && HasBridge();
  const Checks = client.SystemChecks;
  const Cpu = client.Online ? client.Vitals?.CPU?.UsagePercentage : null;
  const RamRaw = client.Online ? Number(client.Vitals?.Ram?.UsagePercentage) : NaN;
  const Ram = Number.isFinite(RamRaw) ? RamRaw : null;
  const Waiting = 'Waiting for the client';
  const Uptime = client.Online ? UptimeSeconds(client) : null;
  const Booted = FormatWhen(client.BootTime);

  const Cards: Array<{
    key: SystemCheckKey;
    title: string;
    summary: string;
    monitored: boolean;
    chart?: 'Cpu' | 'Ram';
    limit?: number | null;
    check: Record<string, unknown> | null | undefined;
    rows: EditableRow[];
  }> = [
    {
      key: 'cpu',
      title: 'CPU',
      summary: !client.Online ? 'Offline' : Cpu == null ? Waiting : `${Cpu.toFixed(0)}% used`,
      monitored: !!Checks?.Cpu,
      check: Checks?.Cpu as Record<string, unknown> | null | undefined,
      chart: 'Cpu',
      limit: Checks?.Cpu?.MaxPercent,
      rows: Checks?.Cpu
        ? [
            {
              label: 'Maximum usage',
              value: Checks.Cpu.MaxPercent != null ? `${Checks.Cpu.MaxPercent}%` : '-',
              active: Checks.Cpu.MaxPercent != null,
              failing: CheckAlarms(client, 'cpu').length > 0,
              field: 'MaxPercent',
              input: { kind: 'number', unit: '%', fallback: SYSTEM_DEFAULTS.MaxPercent },
            },
            {
              label: 'For at least',
              value: `${Checks.Cpu.SustainSeconds}s`,
              active: true,
              failing: false,
              field: 'SustainSeconds',
              tickless: true,
              input: { kind: 'number', unit: 's', fallback: SYSTEM_DEFAULTS.SustainSeconds },
            },
          ]
        : [],
    },
    {
      key: 'ram',
      title: 'Memory',
      summary: !client.Online
        ? 'Offline'
        : Ram == null
          ? Waiting
          : `${Ram.toFixed(0)}% used${
              client.Vitals?.Ram?.Used != null && client.Vitals?.Ram?.Total != null
                ? ` · ${FormatMemory(client.Vitals.Ram.Used)} of ${FormatMemory(client.Vitals.Ram.Total)}`
                : ''
            }`,
      monitored: !!Checks?.Ram,
      check: Checks?.Ram as Record<string, unknown> | null | undefined,
      chart: 'Ram',
      limit: Checks?.Ram?.MaxPercent,
      rows: Checks?.Ram
        ? [
            {
              label: 'Maximum usage',
              value: Checks.Ram.MaxPercent != null ? `${Checks.Ram.MaxPercent}%` : '-',
              active: Checks.Ram.MaxPercent != null,
              failing: CheckAlarms(client, 'ram').length > 0,
              field: 'MaxPercent',
              input: { kind: 'number', unit: '%', fallback: SYSTEM_DEFAULTS.MaxPercent },
            },
            {
              label: 'For at least',
              value: `${Checks.Ram.SustainSeconds}s`,
              active: true,
              failing: false,
              field: 'SustainSeconds',
              tickless: true,
              input: { kind: 'number', unit: 's', fallback: SYSTEM_DEFAULTS.SustainSeconds },
            },
          ]
        : [],
    },
    {
      key: 'uptime',
      title: 'Uptime',
      summary: !client.Online
        ? Booted
          ? `Offline - last booted ${Booted}`
          : 'Unknown (offline)'
        : Uptime == null
          ? Waiting
          : Booted
            ? `${FormatDuration(Uptime)} (booted ${Booted})`
            : FormatDuration(Uptime),
      monitored: !!Checks?.Uptime,
      check: Checks?.Uptime as Record<string, unknown> | null | undefined,
      rows: Checks?.Uptime
        ? [
            {
              label: 'Maximum uptime',
              value: Checks.Uptime.MaxDays != null ? `${Checks.Uptime.MaxDays} days` : '-',
              active: Checks.Uptime.MaxDays != null,
              failing: CheckAlarms(client, 'uptime').length > 0,
              field: 'MaxDays',
              input: { kind: 'number', unit: 'days', fallback: SYSTEM_DEFAULTS.MaxDays },
            },
          ]
        : [],
    },
  ];

  return (
    <>
      <SectionTitle>Usage</SectionTitle>
      {Cards.map((Card_) => {
        const Alarms = CheckAlarms(client, Card_.key);
        const Samples = Card_.chart ? vitals.data?.[Card_.chart] || [] : [];
        return (
          <ItemCard
            key={Card_.key}
            title={Card_.title}
            subtitle={Card_.summary}
            badge={CheckBadge(Card_.monitored, Alarms.length > 0)}
            issues={Alarms.map((Alarm) => ResourceAlarmText(Alarm))}
          >
            {Card_.chart ? (
              <MetricBars buckets={BuildMetricBuckets(Samples)} limit={Card_.limit ?? null} />
            ) : null}
            {Card_.monitored ? (
              <CardConditions
                editing={Editing}
                rows={Card_.rows}
                fields={SystemFields(Card_.key, Card_.check)}
                onCommit={(Fields) =>
                  SendClientResult(client.UUID, SystemConditionCall(Card_.key, Fields))
                }
              />
            ) : null}
            {Editing ? (
              <MonitorToggle
                monitored={Card_.monitored}
                what={Card_.key === 'uptime' ? 'uptime' : `${Card_.title} usage`}
                onToggle={(Next) => SendClientCall(client.UUID, SystemMonitorCall(Card_.key, Next))}
              />
            ) : null}
          </ItemCard>
        );
      })}
    </>
  );
}

// --- Power & Thermal ---------------------------------------------------------

export function PowerTab({ client }: { client: ClientView }) {
  const T = useTheme();
  const Editing = useClientEditing() && HasBridge();
  const Power = client.PowerStatus;
  const Temps = client.Temperatures;
  const PowerState = CollectorStateOf(client, Power, [3, 22, 0]);
  const TempState = CollectorStateOf(client, Temps, [3, 22, 0]);
  const Checks = client.SystemChecks;
  const PowerAlarms = CheckAlarms(client, 'power');
  const ThermalAlarms = CheckAlarms(client, 'thermal');
  const Battery = Power?.Battery;
  const MaxCelsius = Checks?.Thermal?.MaxCelsius ?? null;
  const KindOrder = ['cpu', 'gpu', 'system', 'storage', 'battery', 'other'];
  const Sensors = [...(Temps?.Sensors || [])].sort(
    (A, B) => KindOrder.indexOf(A.Kind) - KindOrder.indexOf(B.Kind) || B.Celsius - A.Celsius
  );
  const Hottest = [...Sensors].sort((A, B) => B.Celsius - A.Celsius)[0];

  // What this machine can be held to. Until a report says otherwise every
  // condition is assumed reportable; one already set can always be cleared.
  const PowerKnown = PowerState === 'ok';
  const TempKnown = TempState === 'ok';
  const PowerUnsupported = [
    PowerKnown && Power?.OnBattery == null ? 'RequireMains' : null,
    PowerKnown && Battery?.Percent == null ? 'MinBatteryPercent' : null,
    PowerKnown && Battery?.Charging == null ? 'ChargingBelowPercent' : null,
  ].filter((Field): Field is string => !!Field);
  const ThermalUnsupported = [
    TempKnown && !Sensors.length ? 'MaxCelsius' : null,
    TempKnown && !Temps?.ThermalState ? 'MaxThermalState' : null,
  ].filter((Field): Field is string => !!Field);
  const PowerFields = SystemFields(
    'power',
    Checks?.Power as Record<string, unknown> | null | undefined,
    PowerUnsupported
  );
  const ThermalFields = SystemFields(
    'thermal',
    Checks?.Thermal as Record<string, unknown> | null | undefined,
    ThermalUnsupported
  );
  // A machine that cannot report power or temperatures is not offered the
  // check, unless it is already monitored (so it can be stopped).
  const CanMonitor = (State: string, Monitored: boolean) =>
    Monitored || (State !== 'outdated' && State !== 'unsupported');
  const Ago = (At: number | null | undefined) =>
    At
      ? `${FormatWhen(At)} (${FormatDuration((Date.now() - At) / 1000)} ago)`
      : 'Not since the client started';

  const PowerSummary =
    PowerState === 'ok'
      ? [
          Power?.OnBattery == null ? null : Power.OnBattery ? 'On battery' : 'Mains',
          Battery
            ? `Battery ${Battery.Percent != null ? `${Battery.Percent}%` : 'unknown'}${
                Battery.Charging == null ? '' : Battery.Charging ? ', charging' : ', not charging'
              }`
            : 'No battery',
        ]
          .filter(Boolean)
          .join(' · ')
      : null;
  const ThermalSummary =
    TempState === 'ok'
      ? `${Hottest ? `Hottest ${FormatCelsius(Hottest.Celsius)} (${Hottest.Name})` : 'No readable sensors'}${
          Temps?.ThermalState ? ` · Thermal state ${ThermalStateLabel(Temps.ThermalState)}` : ''
        }`
      : null;

  return (
    <>
      <SectionTitle>Power</SectionTitle>
      <ItemCard
        title="Power"
        subtitle={PowerSummary}
        badge={CheckBadge(!!Checks?.Power, PowerAlarms.length > 0)}
        issues={PowerAlarms.map((Alarm) => ResourceAlarmText(Alarm))}
      >
        {PowerState !== 'ok' ? (
          <CollectorMessage
            state={PowerState}
            client={client}
            platform={Power?.Status?.Platform}
            message={Power?.Status?.Message}
            noun="Power"
            what="battery, mains power and sleep"
            minVersion="3.22.0"
          />
        ) : (
          <View style={Styles.Lines}>
            {Power?.OnBattery && Battery?.TimeRemainingMinutes != null ? (
              <Line
                label="Time Remaining"
                value={FormatDuration(Battery.TimeRemainingMinutes * 60)}
              />
            ) : null}
            <Line label="Last Sleep" value={Ago(Power?.LastSuspendAt)} />
            <Line label="Last Wake" value={Ago(Power?.LastResumeAt)} />
          </View>
        )}
        {Checks?.Power ? (
          <CardConditions
            editing={Editing}
            fields={PowerFields}
            onCommit={(Fields) =>
              SendClientResult(client.UUID, SystemConditionCall('power', Fields))
            }
            rows={[
              {
                label: 'On mains power',
                value: Power?.OnBattery == null ? '-' : Power.OnBattery ? 'No' : 'Yes',
                active: !!Checks.Power.RequireMains,
                failing: PowerAlarms.some((Alarm) => Alarm.Key === 'power'),
                field: 'RequireMains',
                unsupported: !('RequireMains' in PowerFields),
              },
              {
                label: 'Minimum battery',
                value:
                  Checks.Power.MinBatteryPercent != null
                    ? `${Checks.Power.MinBatteryPercent}%`
                    : '-',
                active: Checks.Power.MinBatteryPercent != null,
                failing: PowerAlarms.some((Alarm) => Alarm.Key === 'battery'),
                field: 'MinBatteryPercent',
                unsupported: !('MinBatteryPercent' in PowerFields),
                input: { kind: 'number', unit: '%', fallback: SYSTEM_DEFAULTS.MinBatteryPercent },
              },
              {
                label: 'Charging when below',
                value:
                  Checks.Power.ChargingBelowPercent != null
                    ? `${Checks.Power.ChargingBelowPercent}%`
                    : '-',
                active: Checks.Power.ChargingBelowPercent != null,
                failing: PowerAlarms.some((Alarm) => Alarm.Key === 'charging'),
                field: 'ChargingBelowPercent',
                unsupported: !('ChargingBelowPercent' in PowerFields),
                input: {
                  kind: 'number',
                  unit: '%',
                  fallback: SYSTEM_DEFAULTS.ChargingBelowPercent,
                },
              },
            ]}
          />
        ) : null}
        {Editing && CanMonitor(PowerState, !!Checks?.Power) ? (
          <MonitorToggle
            monitored={!!Checks?.Power}
            what="power"
            onToggle={(Next) => SendClientCall(client.UUID, SystemMonitorCall('power', Next))}
          />
        ) : null}
      </ItemCard>

      <SectionTitle>Thermal</SectionTitle>
      <ItemCard
        title="Thermal"
        subtitle={ThermalSummary}
        badge={CheckBadge(!!Checks?.Thermal, ThermalAlarms.length > 0)}
        issues={ThermalAlarms.map((Alarm) => ResourceAlarmText(Alarm))}
      >
        {TempState !== 'ok' ? (
          <CollectorMessage
            state={TempState}
            client={client}
            platform={Temps?.Status?.Platform}
            message={Temps?.Status?.Message}
            noun="Temperatures"
            what="temperatures"
            minVersion="3.22.0"
          />
        ) : Sensors.length ? (
          <View style={Styles.Lines}>
            {Sensors.map((Sensor) => (
              <Line
                key={`${Sensor.Kind}:${Sensor.Name}`}
                label={Sensor.Name}
                value={FormatCelsius(Sensor.Celsius)}
                failing={MaxCelsius != null && Sensor.Celsius > MaxCelsius}
              />
            ))}
          </View>
        ) : Temps?.Status?.Message ? (
          <Text style={[Styles.Small, { color: T.TextMuted }]}>{Temps.Status.Message}</Text>
        ) : null}
        {Checks?.Thermal ? (
          <CardConditions
            editing={Editing}
            fields={ThermalFields}
            onCommit={(Fields) =>
              SendClientResult(client.UUID, SystemConditionCall('thermal', Fields))
            }
            rows={[
              {
                label: 'Maximum temperature',
                value: MaxCelsius != null ? `${MaxCelsius}°C` : '-',
                active: MaxCelsius != null,
                failing: ThermalAlarms.some((Alarm) => Alarm.Key === 'temperature'),
                field: 'MaxCelsius',
                unsupported: !('MaxCelsius' in ThermalFields),
                input: { kind: 'number', unit: '°C', fallback: SYSTEM_DEFAULTS.MaxCelsius },
              },
              {
                label: 'Maximum thermal state',
                value: Checks.Thermal.MaxThermalState
                  ? ThermalStateLabel(Checks.Thermal.MaxThermalState)
                  : '-',
                active: !!Checks.Thermal.MaxThermalState,
                failing: ThermalAlarms.some((Alarm) => Alarm.Key === 'thermal'),
                field: 'MaxThermalState',
                unsupported: !('MaxThermalState' in ThermalFields),
                input: {
                  kind: 'select',
                  options: THERMAL_STATE_OPTIONS,
                  fallback: SYSTEM_DEFAULTS.MaxThermalState,
                },
              },
            ]}
          />
        ) : null}
        {Editing && CanMonitor(TempState, !!Checks?.Thermal) ? (
          <MonitorToggle
            monitored={!!Checks?.Thermal}
            what="temperature"
            onToggle={(Next) => SendClientCall(client.UUID, SystemMonitorCall('thermal', Next))}
          />
        ) : null}
      </ItemCard>
    </>
  );
}

const Styles = StyleSheet.create({
  MacRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Medium,
    paddingHorizontal: Spacing.Large,
    paddingVertical: Spacing.Medium,
  },
  MacText: { flex: 1, gap: 2 },
  Mono: { fontFamily: 'Menlo', fontSize: FontSize.Body },
  Small: { fontSize: FontSize.Small },
  MacTag: {
    fontSize: 11,
    fontWeight: '700',
    borderRadius: Radius.Pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  Bar: { height: 6, borderRadius: 3, overflow: 'hidden' },
  BarFill: { height: '100%', borderRadius: 3 },
  UsageBlock: { gap: 4 },
  Level: { flexDirection: 'row', alignItems: 'center', gap: Spacing.Small },
  LevelBar: { flex: 1 },
  Screen: {
    width: 30,
    height: 30,
    borderRadius: Radius.Small,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ScreenNumber: { fontSize: FontSize.Body, fontWeight: '700' },
  Lines: { gap: 6 },
});
