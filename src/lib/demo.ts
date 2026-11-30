// Demo mode - a canned workspace with no server behind it.
//
// Two problems share one solution here.
//
// App Review cannot reach a ShowTrak server. LAN-only apps get rejected as
// non-functional often enough that submitting without a way to drive the whole
// UI is a gamble, and a rejection costs about a week plus every resubmission
// after it.
//
// And the app is largely built on a simulator, where there is no server either.
// A demo workspace that exercises every screen is the difference between
// developing against real state and developing against an empty list.
//
// It is a CONTROLLER, not a mock: it satisfies the same surface the SDK client
// does, so every screen runs unmodified. Nothing in the UI knows demo mode
// exists - which is the only way this stays honest as the app grows.

import type {
  AlertRuleView,
  MonitoringActionFavouriteView,
  PublicSetting,
  AuditLogPage,
  AuditLogQuery,
  Capabilities,
  ClientDetail,
  ClientHistorySeries,
  ClientVariableView,
  ClientView,
  ClientVitalsHistory,
  DummyClientView,
  ExecutionOutputView,
  FreeKioskCommandDef,
  FreeKioskCapture,
  FreeKioskCommandSummary,
  FreeKioskMetricCatalog,
  FreeKioskMetricSeries,
  FreeKioskTerminalView,
  GroupView,
  HistorySample,
  MonitoringActionSummary,
  MonitorLiveLevelsSnapshot,
  MonitoringMethodView,
  MonitoringTargetView,
  NamedHistorySeries,
  PendingAdoptionView,
  ResultTuple,
  RpcResult,
  ScriptExecutionView,
  ScriptView,
  TagView,
} from '@showtrak/server-sdk';
import { DeriveClientStatus, ClientLabel, StatusColour, StatusRgb } from '@showtrak/server-sdk';

/**
 * The slice of the SDK client the app actually uses.
 *
 * Structural rather than a class, so the demo controller is interchangeable with
 * a real session at the type level and any screen reaching for something not
 * listed here is a compile error rather than a runtime crash in demo mode.
 */
export interface Controller {
  getAllClients(): ClientView[];
  getClient(slug: string): ClientView | undefined;
  getGroups(): GroupView[];
  getTags(): TagView[];
  getScripts(): ScriptView[];
  getScriptExecutions(): ScriptExecutionView[];
  getMode(): 'SHOW' | 'EDIT';
  getAlertsEnabled(): boolean;
  /** Devices waiting for adoption. Optional: the demo has no network to discover them on. */
  getPendingAdoption?(): PendingAdoptionView[];
  getMonitoringFavourites?(): MonitoringActionFavouriteView[];
  getAlertRules?(): AlertRuleView[];
  getPublicSettings?(): PublicSetting[];
  getCapabilities(): Capabilities;
  getClientStatus(slug: string): ReturnType<typeof DeriveClientStatus> | undefined;
  getClientStatusColour(slug: string): string | undefined;
  getClientStatusRgb(slug: string): [number, number, number] | undefined;
  getClientLabel(slug: string): string | undefined;
  getGroupStatus(slug: string): ReturnType<typeof DeriveClientStatus>;
  getTagStatus(slug: string): ReturnType<typeof DeriveClientStatus>;
  getTagMembers(slug: string): ClientView[];
  getAllStatus(): ReturnType<typeof DeriveClientStatus>;
  isConnected(): boolean;
  disconnect(): void;

  wolAll(): Promise<{ ok: boolean; detail: string }>;
  wolClient(slug: string): Promise<{ ok: boolean; detail: string }>;
  wolGroup(slug: string): Promise<{ ok: boolean; detail: string }>;
  runScriptOnClient(slug: string, scriptSlug: string): Promise<{ ok: boolean; detail: string }>;
  runScriptOnGroup(slug: string, scriptSlug: string): Promise<{ ok: boolean; detail: string }>;
  runScriptOnAll(scriptSlug: string): Promise<{ ok: boolean; detail: string }>;
  identify(slug: string): Promise<{ ok: boolean; detail: string }>;
  stopIdentify(slug: string): Promise<{ ok: boolean; detail: string }>;
  enterShowMode(): Promise<{ ok: boolean; detail: string }>;
  enterEditMode(): Promise<{ ok: boolean; detail: string }>;
  toggleMode(): Promise<{ ok: boolean; detail: string }>;
  alertsOn(): Promise<{ ok: boolean; detail: string }>;
  alertsOff(): Promise<{ ok: boolean; detail: string }>;
  saveShow(): Promise<{ ok: boolean; detail: string }>;

  createGroup(title: string): Promise<{ ok: boolean }>;
  renameGroup(groupId: number, title: string): Promise<{ ok: boolean }>;
  deleteGroup(groupId: number): Promise<{ ok: boolean }>;
  updateClient(uuid: string, changes: Record<string, unknown>): Promise<{ ok: boolean }>;

  refreshCapabilities(): Promise<Capabilities>;

  // Detail reads. Optional because the demo controller has no server behind it
  // to read from - the detail screen checks for them and shows what it has from
  // the live cache instead, rather than the demo faking a history it invented.
  getClientDetail?(uuid: string): Promise<RpcResult<ClientDetail | null>>;
  getClientHistory?(uuid: string): Promise<RpcResult<HistorySample[]>>;
  getClientApplicationHistory?(uuid: string): Promise<RpcResult<NamedHistorySeries[]>>;
  getClientUsbHistory?(uuid: string): Promise<RpcResult<NamedHistorySeries[]>>;
  getClientDisplayHistory?(uuid: string): Promise<RpcResult<NamedHistorySeries[]>>;
  getClientAudioHistory?(uuid: string): Promise<RpcResult<ClientHistorySeries[]>>;
  getClientNetworkHistory?(uuid: string): Promise<RpcResult<ClientHistorySeries[]>>;
  getClientStorageHistory?(uuid: string): Promise<RpcResult<ClientHistorySeries[]>>;
  getClientSystemCheckHistory?(uuid: string): Promise<RpcResult<ClientHistorySeries[]>>;
  getClientVitalsHistory?(uuid: string): Promise<RpcResult<ClientVitalsHistory>>;
  getClientVariables?(uuid: string): Promise<RpcResult<ClientVariableView[]>>;

  // The other entity kinds' views, and the audit log every kind has a slice of.
  getMonitoringTarget?(targetId: number): Promise<RpcResult<MonitoringTargetView | null>>;
  getMonitoringCheckHistory?(checkId: number): Promise<RpcResult<HistorySample[]>>;
  getMonitoringMethods?(): Promise<RpcResult<MonitoringMethodView[]>>;
  getDummyClient?(uuid: string): Promise<RpcResult<DummyClientView | null>>;
  getDummyClientHistory?(uuid: string): Promise<RpcResult<HistorySample[]>>;
  getFreeKioskTerminal?(uuid: string): Promise<RpcResult<FreeKioskTerminalView | null>>;
  getFreeKioskMetrics?(): Promise<RpcResult<FreeKioskMetricCatalog | null>>;
  getFreeKioskCommands?(): Promise<RpcResult<FreeKioskCommandDef[]>>;
  getFreeKioskHistory?(uuid: string): Promise<RpcResult<FreeKioskMetricSeries[]>>;
  getAuditLog?(query: AuditLogQuery): Promise<RpcResult<AuditLogPage>>;

  runMonitoringAction?(
    targetIds: number[],
    method: string,
    actionId: string,
    params?: Record<string, unknown>,
    checkIds?: number[] | null
  ): Promise<RpcResult<ResultTuple<MonitoringActionSummary>>>;
  freeKioskCommand?(
    uuids: string[],
    commandId: string,
    args?: Record<string, unknown>
  ): Promise<RpcResult<ResultTuple<FreeKioskCommandSummary>>>;
  freeKioskRunNow?(uuids: string[]): Promise<RpcResult<ResultTuple>>;

  // The execution panel's Retry and console (server 3.32+, the remote script
  // permission). Optional: the demo's executions are canned, with nothing to
  // retry and no console behind them.
  retryExecutions?(requestIds: string[]): Promise<RpcResult<ResultTuple<{ Retried: number }>>>;
  getExecutionOutput?(
    requestId: string,
    afterSeq?: number
  ): Promise<RpcResult<ResultTuple<ExecutionOutputView>>>;
  freeKioskCaptureScreenshot?(uuid: string): Promise<RpcResult<ResultTuple<FreeKioskCapture>>>;

  /**
   * The management bridge itself, for the editors. Every channel the server's
   * remote allowlist names, gated there by mode and permission.
   */
  rpc?(channel: string, args?: unknown[]): Promise<RpcResult<unknown>>;

  // Live audio meters for a monitor, streamed while open.
  openLiveLevels?(targetId: number): Promise<RpcResult<MonitorLiveLevelsSnapshot>>;
  closeLiveLevels?(): void;
  on?(event: 'liveLevels', listener: (snapshot: MonitorLiveLevelsSnapshot) => void): () => void;
}

// A workspace with enough variety that every visual state has something to show:
// online, degraded, offline, an unassigned slot, and each of the non-client
// entity kinds the server projects into the same list.
function DemoClients(): ClientView[] {
  return [
    Entity({
      Slug: 'foh-playback',
      Nickname: 'FOH Playback',
      Hostname: 'FOH-PC-01',
      GroupID: 1,
      IP: '10.0.4.11',
      Vitals: DemoVitals(37, 61.4),
    }),
    Entity({
      Slug: 'foh-backup',
      Nickname: 'FOH Backup',
      Hostname: 'FOH-PC-02',
      GroupID: 1,
      IP: '10.0.4.12',
      Vitals: DemoVitals(12, 44.8),
    }),
    Entity({
      Slug: 'stage-left',
      Nickname: 'Stage Left Projector PC',
      Hostname: 'SL-PC-01',
      GroupID: 2,
      IP: '10.0.4.21',
      Degraded: true,
      DegradedWarnings: ['Missing USB Device'],
      Vitals: DemoVitals(88, 79.2),
    }),
    Entity({
      Slug: 'stage-right',
      Nickname: 'Stage Right Projector PC',
      Hostname: 'SR-PC-01',
      GroupID: 2,
      IP: '10.0.4.22',
      Online: false,
      // Roughly two hours ago, so the offline counter shows a realistic figure
      // rather than starting from zero every time the demo is opened.
      LastSeen: Date.now() - 7_412_000,
    }),
    Entity({
      Slug: 'lx-desk',
      Nickname: 'Lighting Desk',
      Hostname: 'LX-01',
      GroupID: 3,
      IP: '10.0.4.31',
      Vitals: DemoVitals(4, 22.6),
    }),
    Entity({
      Slug: 'spare-slot',
      Nickname: 'Spare Slot',
      Hostname: null,
      GroupID: 3,
      Unassigned: true,
      Online: false,
    }),
    Entity({
      Type: 'monitor',
      UUID: 'monitor:1',
      Slug: 'ups-fault',
      Nickname: 'UPS Fault Relay',
      GroupID: 4,
    }),
    Entity({
      Type: 'monitor',
      UUID: 'monitor:2',
      Slug: 'core-switch',
      Nickname: 'Core Switch',
      GroupID: 4,
      Online: false,
    }),
    Entity({
      Type: 'dummy',
      UUID: 'dummy:1',
      Slug: 'house-lights',
      Nickname: 'House Lights Controller',
      GroupID: 4,
    }),
    Entity({
      Type: 'freekiosk',
      UUID: 'kiosk:1',
      Slug: 'lobby-kiosk',
      Nickname: 'Lobby Kiosk',
      GroupID: 5,
      Degraded: true,
    }),
  ];
}

// Plausible rather than round: 0%/50%/100% bars look like placeholders, and a
// reviewer judging whether the app does anything reads that as unfinished.
function DemoVitals(cpu: number, ram: number) {
  return {
    CPU: { UsagePercentage: cpu },
    Ram: {
      Total: 17_179_869_184,
      Used: Math.round(17_179_869_184 * (ram / 100)),
      UsagePercentage: ram.toFixed(2),
    },
    Uptime: { Formatted: '18:42:07' },
  };
}

function Entity(overrides: Partial<ClientView> & { Slug: string }): ClientView {
  return {
    Type: 'client',
    UUID: `demo-${overrides.Slug}`,
    IP: null,
    LastSeen: null,
    Vitals: null,
    DegradedWarnings: [],
    Nickname: null,
    Hostname: null,
    OperatingSystem: 'Windows',
    VersionLabel: '3.18.0',
    GroupID: null,
    Online: true,
    Degraded: false,
    Unassigned: false,
    Integrated: false,
    Identifying: false,
    ...overrides,
  } as ClientView;
}

const DEMO_GROUPS: GroupView[] = [
  { GroupID: 1, Title: 'Front of House', Slug: 'front-of-house', Weight: 0 },
  { GroupID: 2, Title: 'Stage', Slug: 'stage', Weight: 1 },
  { GroupID: 3, Title: 'Control', Slug: 'control', Weight: 2 },
  { GroupID: 4, Title: 'Infrastructure', Slug: 'infrastructure', Weight: 3 },
  { GroupID: 5, Title: 'Front of House Public', Slug: 'foh-public', Weight: 4 },
];

const DEMO_TAGS: TagView[] = [
  {
    TagID: 1,
    Slug: 'projectors',
    Colour: 4,
    Icon: 'projector',
    Display: 'both',
    Scope: { Workspace: false, Groups: [2], Clients: [], Tags: [] },
  },
  {
    TagID: 2,
    Slug: 'critical',
    Colour: 0,
    Icon: 'exclamation-triangle',
    Display: 'both',
    Scope: { Workspace: false, Groups: [1, 4], Clients: [], Tags: [] },
  },
] as unknown as TagView[];

// Shaped like the server's catalogue, so demo mode exercises the same targeting
// and confirmation rules a real workspace does: Reboot asks loudly, and Launch
// Playback is whitelisted to Front of House, so it only appears there.
const DemoScript = (Script: ScriptView): ScriptView => ({
  CompatiblePlatforms: ['Windows', 'macOS', 'Linux'],
  isEnabled: true,
  Whitelist: null,
  Confirmation: false,
  ConfirmationLevel: 'None',
  ...Script,
});

const DEMO_SCRIPTS: ScriptView[] = [
  DemoScript({
    ID: 'reboot',
    Name: 'Reboot',
    Colour: 0,
    Confirmation: true,
    ConfirmationLevel: 'Critical',
  }),
  DemoScript({
    ID: 'launch-playback',
    Name: 'Launch Playback',
    Colour: 3,
    Whitelist: { Workspace: false, Groups: [1], Clients: [], Tags: [] },
  }),
  DemoScript({
    ID: 'kill-playback',
    Name: 'Kill Playback',
    Colour: 1,
    Confirmation: true,
    ConfirmationLevel: 'Standard',
  }),
  DemoScript({ ID: 'clear-cache', Name: 'Clear Cache', Colour: 6 }),
];

/**
 * Build a demo controller.
 *
 * `onChange` is the session's notify hook, so a demo mutation re-renders exactly
 * as a server push would - including the small delays below. Instant, always-
 * successful actions would make demo mode feel unlike the real thing in the one
 * dimension a reviewer actually judges: whether the app does something.
 */
export function CreateDemoController(onChange: () => void): Controller {
  let Clients = DemoClients();
  let Mode: 'SHOW' | 'EDIT' = 'SHOW';
  let AlertsEnabled = true;
  let Groups = [...DEMO_GROUPS];
  let NextGroupId = 6;

  const Find = (slug: string) => Clients.find((Entry) => Entry.Slug === slug);

  const Ok = async (detail: string) => {
    // A beat, so the UI's pending state is visible rather than flickering. Real
    // commands cross a network and take about this long.
    await new Promise((resolve) => setTimeout(resolve, 220));
    onChange();
    return { ok: true, detail };
  };

  // The demo tags are group-scoped, so membership is the union of their groups.
  // Deliberately simpler than the SDK's real scope walk: this exists to make the
  // filter demonstrable, not to be a second implementation of the rules.
  const MembersOfTag = (slug: string) => {
    const Tag = DEMO_TAGS.find((Entry) => Entry.Slug === slug);
    const Scope = (Tag as { Scope?: { Groups?: number[] } } | undefined)?.Scope;
    if (!Scope) return [];
    const Groups_ = Scope.Groups || [];
    return Clients.filter(
      (Entry) => typeof Entry.GroupID === 'number' && Groups_.includes(Entry.GroupID)
    );
  };

  const MembersOfGroup = (slug: string) => {
    const Group = Groups.find((Entry) => Entry.Slug === slug);
    if (!Group) return [];
    return Clients.filter((Entry) => Entry.GroupID === Group.GroupID);
  };

  const Aggregate = (Members: ClientView[]) => {
    if (!Members.length) return 'OFFLINE' as const;
    const Statuses = Members.map(DeriveClientStatus);
    if (Statuses.every((Status) => Status === 'IDLE')) return 'IDLE' as const;
    if (Statuses.every((Status) => Status === 'OFFLINE')) return 'OFFLINE' as const;
    if (Statuses.every((Status) => Status === 'ONLINE')) return 'ONLINE' as const;
    return 'DEGRADED' as const;
  };

  return {
    getAllClients: () => Clients,
    getClient: (slug) => Find(slug),
    getGroups: () => Groups,
    getTags: () => DEMO_TAGS,
    getScripts: () => DEMO_SCRIPTS,
    // Demo mode has no agent to run anything, so nothing is ever executing.
    // An invented progress bar would be the one part of the demo that claims
    // something is happening when nothing is.
    getScriptExecutions: () => [],
    getMode: () => Mode,
    getAlertsEnabled: () => AlertsEnabled,
    getCapabilities: (): Capabilities => ({
      editMode: Mode === 'EDIT',
      clientManagement: Mode === 'EDIT',
      groupManagement: Mode === 'EDIT',
      monitoringManagement: Mode === 'EDIT',
      alertManagement: Mode === 'EDIT',
      monitoringActions: true,
      identify: true,
      scripts: true,
      remoteScripts: true,
      wol: true,
    }),
    getClientStatus: (slug) => {
      const Client = Find(slug);
      return Client ? DeriveClientStatus(Client) : undefined;
    },
    getClientStatusColour: (slug) => {
      const Client = Find(slug);
      return Client ? StatusColour(DeriveClientStatus(Client)) : undefined;
    },
    getClientStatusRgb: (slug) => {
      const Client = Find(slug);
      return Client ? StatusRgb(DeriveClientStatus(Client)) : undefined;
    },
    getClientLabel: (slug) => {
      const Client = Find(slug);
      return Client ? ClientLabel(Client) : undefined;
    },
    getGroupStatus: (slug) => Aggregate(MembersOfGroup(slug)),
    getTagStatus: (slug) => Aggregate(MembersOfTag(slug)),
    getTagMembers: (slug) => MembersOfTag(slug),
    getAllStatus: () => Aggregate(Clients),
    isConnected: () => true,
    disconnect: () => {},

    wolAll: () => Ok('Wake sent to every client'),
    wolClient: (slug) => Ok(`Wake sent to ${slug}`),
    wolGroup: (slug) => Ok(`Wake sent to ${slug}`),
    runScriptOnClient: (slug, script) => Ok(`Ran ${script} on ${slug}`),
    runScriptOnGroup: (slug, script) => Ok(`Ran ${script} on ${slug}`),
    runScriptOnAll: (script) => Ok(`Ran ${script} everywhere`),

    identify: async (slug) => {
      // Actually flip the flag: the point of identify is visible feedback, and a
      // demo that silently succeeds teaches nothing about what the control does.
      Clients = Clients.map((Entry) =>
        Entry.Slug === slug ? { ...Entry, Identifying: true } : Entry
      );
      return Ok(`Identifying ${slug}`);
    },
    stopIdentify: async (slug) => {
      Clients = Clients.map((Entry) =>
        Entry.Slug === slug ? { ...Entry, Identifying: false } : Entry
      );
      return Ok(`Stopped identifying ${slug}`);
    },

    enterShowMode: async () => {
      Mode = 'SHOW';
      return Ok('Show mode');
    },
    enterEditMode: async () => {
      Mode = 'EDIT';
      return Ok('Edit mode');
    },
    toggleMode: async () => {
      Mode = Mode === 'SHOW' ? 'EDIT' : 'SHOW';
      return Ok(`${Mode === 'SHOW' ? 'Show' : 'Edit'} mode`);
    },
    alertsOn: async () => {
      AlertsEnabled = true;
      return Ok('Alerts on');
    },
    alertsOff: async () => {
      AlertsEnabled = false;
      return Ok('Alerts off');
    },
    saveShow: () => Ok('Show saved'),

    createGroup: async (title) => {
      const Slug = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      Groups = [
        ...Groups,
        { GroupID: NextGroupId, Title: title, Slug: Slug || `group-${NextGroupId}`, Weight: 99 },
      ];
      NextGroupId += 1;
      await Ok('Group created');
      return { ok: true };
    },
    renameGroup: async (groupId, title) => {
      Groups = Groups.map((Group) =>
        Group.GroupID === groupId ? { ...Group, Title: title } : Group
      );
      await Ok('Group renamed');
      return { ok: true };
    },
    deleteGroup: async (groupId) => {
      Groups = Groups.filter((Group) => Group.GroupID !== groupId);
      Clients = Clients.map((Entry) =>
        Entry.GroupID === groupId ? { ...Entry, GroupID: null } : Entry
      );
      await Ok('Group deleted');
      return { ok: true };
    },
    updateClient: async (uuid, changes) => {
      Clients = Clients.map((Entry) => (Entry.UUID === uuid ? { ...Entry, ...changes } : Entry));
      await Ok('Client updated');
      return { ok: true };
    },

    refreshCapabilities: async () => ({
      editMode: Mode === 'EDIT',
      clientManagement: Mode === 'EDIT',
      groupManagement: Mode === 'EDIT',
      monitoringManagement: Mode === 'EDIT',
      alertManagement: Mode === 'EDIT',
      identify: true,
      monitoringActions: true,
      scripts: true,
      remoteScripts: true,
      wol: true,
    }),
  };
}
