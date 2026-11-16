// The live connection to a ShowTrak server.
//
// This is the app's only stateful singleton, and it is deliberately thin: the
// SDK already keeps caches of every entity, updated by server pushes, and emits
// change events. That IS a store. Copying it into Redux/Zustand/TanStack would
// buy nothing and introduce a second version of the truth that can drift from
// the first — which, for a screen an operator trusts to tell them a machine is
// alive, is the worst class of bug this app can have.
//
// So the SDK is the store, this file is the lifecycle, and React reads through
// useSyncExternalStore (see ./hooks).

import { AppState, type AppStateStatus } from 'react-native';
import {
  ShowTrakControlClient,
  type Capabilities,
  type AlertRuleView,
  type ClientView,
  type MonitoringActionFavouriteView,
  type PendingAdoptionView,
  type PublicSetting,
  type RpcResult,
} from '@showtrak/server-sdk';

import { ClearDeviceToken, RememberServer } from '../lib/history';
import { Alerts } from './alerts';
import { PlayAlertSound, PlayCustomAlertAudio } from './sounds';
import { CreateDemoController, type Controller } from '../lib/demo';

export interface ConnectedServer {
  identity: string;
  name: string;
  host: string;
  port: number;
}

export type SessionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  // Distinct from 'connecting': we HAD a session and lost it. The screens stay
  // rendered with their last-known data, marked stale, rather than collapsing to
  // a spinner and throwing away context mid-show.
  | 'reconnecting'
  | 'error'
  // The device's pairing was revoked at the desk. Terminal — reconnecting would
  // only be refused again, so the app must go back to pairing.
  | 'revoked';

export interface SessionSnapshot {
  status: SessionStatus;
  server: ConnectedServer | null;
  /**
   * The rendered data may no longer reflect the server.
   *
   * Set the instant a session drops and cleared only when a fresh full state has
   * arrived. A status grid that is confidently, silently wrong is the single
   * most dangerous thing this app could show.
   */
  stale: boolean;
  errorMessage: string | null;
  demo: boolean;
}

type Listener = () => void;

let Client: Controller | null = null;
let Unsubscribers: Array<() => void> = [];
let AppStateSubscription: { remove(): void } | null = null;

let Snapshot: SessionSnapshot = {
  status: 'idle',
  server: null,
  stale: false,
  errorMessage: null,
  demo: false,
};

const Listeners = new Set<Listener>();

// Bumped on every push the SDK reports. React subscribers read this to know
// something changed without the store having to model what.
let Revision = 0;

function Notify(): void {
  Revision += 1;
  for (const Listener of Listeners) {
    try {
      Listener();
    } catch {
      /* intentional: one bad subscriber must not stop the rest updating */
    }
  }
}

function SetSnapshot(Changes: Partial<SessionSnapshot>): void {
  Snapshot = { ...Snapshot, ...Changes };
  Notify();
}

export const Session = {
  subscribe(listener: Listener): () => void {
    Listeners.add(listener);
    return () => Listeners.delete(listener);
  },

  getSnapshot(): SessionSnapshot {
    return Snapshot;
  },

  getRevision(): number {
    return Revision;
  },

  getController(): Controller | null {
    return Client;
  },

  isConnected(): boolean {
    return Snapshot.status === 'connected';
  },

  /**
   * Connect to a server with an already-issued device token.
   *
   * Pairing happens elsewhere and produces the token; by the time this is called
   * the device is indistinguishable from one paired weeks ago.
   */
  connect(server: ConnectedServer, deviceToken: string): void {
    Session.disconnect();
    Alerts.reset();

    const Instance = new ShowTrakControlClient();
    Client = Instance as unknown as Controller;
    SetSnapshot({
      status: 'connecting',
      server,
      stale: false,
      errorMessage: null,
      demo: false,
    });

    Unsubscribers = [
      Instance.on('connect', () => {
        SetSnapshot({ status: 'connected', stale: false, errorMessage: null });
        void RememberServer({
          identity: server.identity,
          name: server.name,
          lastHost: server.host,
          lastPort: server.port,
          lastConnectedAt: Date.now(),
        });
        // Permissions can only be discovered by asking; do it once per session
        // so the UI can hide what this device may not do.
        void Instance.refreshCapabilities();
      }),
      Instance.on('disconnect', () => {
        // Mark stale rather than clearing: the last-known grid is still the best
        // information available, and it is about to be labelled as old.
        if (Snapshot.status !== 'revoked') {
          SetSnapshot({ status: 'reconnecting', stale: true });
        }
      }),
      Instance.on('error', (message: string) => {
        if (Snapshot.status === 'revoked') return;
        SetSnapshot({
          status: Snapshot.status === 'connected' ? 'reconnecting' : 'error',
          stale: true,
          errorMessage: message,
        });
      }),
      Instance.on('revoked', () => {
        // Terminal. Drop the credential too — retrying it forever is exactly the
        // failure that makes an app look broken rather than locked out.
        void ClearDeviceToken(server.identity);
        SetSnapshot({
          status: 'revoked',
          stale: true,
          errorMessage: 'This device was removed from the server.',
        });
      }),
      Instance.on('clientsChanged', Notify),
      Instance.on('tagsChanged', Notify),
      Instance.on('scriptsChanged', Notify),
      Instance.on('scriptExecutionsChanged', Notify),
      Instance.on('modeChanged', Notify),
      Instance.on('alertsChanged', Notify),
      Instance.on('capabilitiesChanged', Notify),
      Instance.on('pendingAdoptionChanged', Notify),
      Instance.on('favouritesChanged', Notify),
      Instance.on('alertRulesChanged', Notify),
      Instance.on('settingsChanged', Notify),
      // Alerts and their sounds go to app-wide owners rather than any screen, so
      // they reach the operator whichever screen is open.
      Instance.on('alert', (alert) => {
        Alerts.push(alert);
      }),
      Instance.on('playSound', (name) => PlayAlertSound(name)),
      Instance.on('playCustomAudio', (audio) => PlayCustomAlertAudio(audio)),
    ];

    Instance.connect({ host: server.host, port: server.port, deviceToken });

    // iOS suspends sockets in the background, and Android may too under Doze. A
    // socket that LOOKS connected after a long background is the stale-data
    // case, so force a fresh session on the way back rather than trusting it.
    AppStateSubscription = AppState.addEventListener('change', (Next: AppStateStatus) => {
      if (Next !== 'active') return;
      if (!Client || Snapshot.status === 'revoked') return;
      if (Instance.isConnected()) return;
      SetSnapshot({ status: 'reconnecting', stale: true });
      Instance.connect({ host: server.host, port: server.port, deviceToken });
    });
  },

  /**
   * Enter demo mode: a canned workspace, no server, no network.
   *
   * Exists for two reasons that happen to want the same thing. App Review cannot
   * reach a ShowTrak server, and LAN-only apps get rejected as non-functional
   * often enough that shipping without this is a gamble. And it makes the whole
   * UI drivable on a simulator, which is where most of it gets built.
   */
  startDemo(): void {
    Session.disconnect();
    Client = CreateDemoController(Notify);
    SetSnapshot({
      status: 'connected',
      server: { identity: 'demo', name: 'Demo Workspace', host: 'demo', port: 0 },
      stale: false,
      errorMessage: null,
      demo: true,
    });
  },

  disconnect(): void {
    for (const Off of Unsubscribers) {
      try {
        Off();
      } catch {
        /* intentional: teardown is best effort */
      }
    }
    Unsubscribers = [];
    AppStateSubscription?.remove();
    AppStateSubscription = null;
    try {
      Client?.disconnect();
    } catch {
      /* intentional: a disconnect that throws has still ended the session */
    }
    Client = null;
    SetSnapshot({ status: 'idle', server: null, stale: false, errorMessage: null, demo: false });
  },
};

/**
 * Run a command against the live controller.
 *
 * Every screen would otherwise repeat `Controller?.doThing() ?? { ok: false, … }`
 * at each call site, and the one that forgot the fallback would silently do
 * nothing when disconnected — a command that quietly did not run is the worst
 * failure this app has.
 */
export function Act(
  run: (controller: Controller) => Promise<{ ok: boolean; detail: string }>
): Promise<{ ok: boolean; detail: string }> {
  if (!Client) return Promise.resolve({ ok: false, detail: 'Not connected' });
  return run(Client);
}

/** As Act, for the management calls that answer `{ ok }` without a detail. */
export function Manage(
  run: (controller: Controller) => Promise<{ ok: boolean }>
): Promise<{ ok: boolean; detail: string }> {
  if (!Client) return Promise.resolve({ ok: false, detail: 'Not connected' });
  return run(Client).then((Result) => ({
    ok: Result.ok,
    detail: Result.ok ? 'Done' : 'The server refused that change.',
  }));
}

/** Why the server refused an rpc call, in words that say who can fix it. */
export function RefusalText(code: string): string {
  switch (code) {
    case 'edit_mode_required':
      return 'Switch the server to Edit mode first.';
    case 'forbidden':
      return 'ShowTrak Remote is not permitted to do that on this server. It can be allowed under ShowTrak Remote Permissions in the server’s Settings.';
    case 'not_connected':
      return 'Not connected';
    default:
      return 'The server refused that change.';
  }
}

/**
 * Make a change through the management bridge and report what happened.
 *
 * Handlers answer in three shapes, and all three are read here so no screen has
 * to: a refusal before the handler ran (mode, permission), an `[Err, Data]`
 * tuple whose error is the handler's own words, or a `{ Success, Error }`
 * result (live level control). The data is handed back for screens that need
 * what was created.
 */
export async function Change<T = unknown>(
  run: (controller: Controller) => Promise<RpcResult<unknown>> | undefined
): Promise<{ ok: boolean; detail: string; data?: T }> {
  if (!Client) return { ok: false, detail: 'Not connected' };
  const Pending = run(Client);
  if (!Pending) return { ok: false, detail: 'Not available in this session.' };
  const Result = await Pending;
  if (!Result.ok) return { ok: false, detail: RefusalText(Result.code) };
  const Value = Result.result as unknown;
  if (
    Array.isArray(Value) &&
    Value.length === 2 &&
    (Value[0] === null || typeof Value[0] === 'string')
  ) {
    if (Value[0]) return { ok: false, detail: String(Value[0]) };
    return { ok: true, detail: 'Saved', data: Value[1] as T };
  }
  if (Value && typeof Value === 'object' && 'Success' in (Value as object)) {
    const Outcome = Value as { Success: boolean; Error?: string; Detail?: string };
    return Outcome.Success
      ? { ok: true, detail: Outcome.Detail || 'Done' }
      : { ok: false, detail: Outcome.Error || 'The device refused that change.' };
  }
  return { ok: true, detail: 'Saved', data: Value as T };
}

// --- Reads -------------------------------------------------------------------
// Thin, synchronous, and always safe to call. They answer from the SDK's caches
// when connected and from an empty shape when not, so a screen never has to
// guard every read against a null client.

const NO_CAPABILITIES: Capabilities = {
  editMode: false,
  clientManagement: false,
  groupManagement: false,
  monitoringManagement: false,
  alertManagement: false,
  identify: false,
  monitoringActions: false,
  scripts: false,
  remoteScripts: false,
  wol: false,
};

export const Read = {
  clients(): ClientView[] {
    return Client ? Client.getAllClients() : [];
  },
  client(slug: string): ClientView | undefined {
    return Client ? Client.getClient(slug) : undefined;
  },
  groups() {
    return Client ? Client.getGroups() : [];
  },
  tags() {
    return Client ? Client.getTags() : [];
  },
  scripts() {
    return Client ? Client.getScripts() : [];
  },
  scriptExecutions() {
    return Client ? Client.getScriptExecutions() : [];
  },
  mode(): 'SHOW' | 'EDIT' {
    return Client ? Client.getMode() : 'SHOW';
  },
  alertsEnabled(): boolean {
    return Client ? Client.getAlertsEnabled() : false;
  },
  capabilities(): Capabilities {
    return Client ? Client.getCapabilities() : NO_CAPABILITIES;
  },
  /** Devices waiting to be adopted. Empty in demo mode and on servers that do not send it. */
  pendingAdoption(): PendingAdoptionView[] {
    return Client?.getPendingAdoption?.() ?? [];
  },
  /** Starred monitoring actions, offered on a selection of monitors. */
  monitoringFavourites(): MonitoringActionFavouriteView[] {
    return Client?.getMonitoringFavourites?.() ?? [];
  },
  alertRules(): AlertRuleView[] {
    return Client?.getAlertRules?.() ?? [];
  },
  publicSettings(): PublicSetting[] {
    return Client?.getPublicSettings?.() ?? [];
  },
};
