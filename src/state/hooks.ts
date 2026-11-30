// React's window onto the session.
//
// useSyncExternalStore rather than a context full of copied state: the SDK's
// caches are already the source of truth and its reads are synchronous, so the
// only thing React needs is a signal that something changed and a way to read
// the current value. Copying entities into component state would create a second
// version of the truth that can lag the first - on a screen whose whole job is
// to say whether a machine is alive.
//
// The snapshot functions below all memoise on a REVISION counter rather than on
// value equality. useSyncExternalStore requires a referentially stable snapshot
// between changes; the SDK rebuilds `getAllClients()` on every call, so returning
// it raw would hand React a new array every render and loop forever.

import { useCallback, useSyncExternalStore } from 'react';
import type {
  AlertRuleView,
  Capabilities,
  ClientView,
  GroupView,
  MonitoringActionFavouriteView,
  PendingAdoptionView,
  PublicSetting,
  ScriptExecutionView,
  ScriptView,
  TagView,
} from '@showtrak/server-sdk';

import { Read, Session, type SessionSnapshot } from './session';

/** Cache one derived value per revision, so repeat reads are reference-stable. */
function CreateRevisionCache<T>(compute: () => T) {
  let CachedRevision = -1;
  let Cached: T;
  return (): T => {
    const Current = Session.getRevision();
    if (Current !== CachedRevision) {
      CachedRevision = Current;
      Cached = compute();
    }
    return Cached;
  };
}

const ReadClients = CreateRevisionCache<ClientView[]>(() => Read.clients());
const ReadGroups = CreateRevisionCache<GroupView[]>(() => Read.groups());
const ReadTags = CreateRevisionCache<TagView[]>(() => Read.tags());
const ReadScripts = CreateRevisionCache<ScriptView[]>(() => Read.scripts());
const ReadCapabilities = CreateRevisionCache<Capabilities>(() => Read.capabilities());
const ReadExecutions = CreateRevisionCache<ScriptExecutionView[]>(() => Read.scriptExecutions());
const ReadPending = CreateRevisionCache<PendingAdoptionView[]>(() => Read.pendingAdoption());
const ReadFavourites = CreateRevisionCache<MonitoringActionFavouriteView[]>(() =>
  Read.monitoringFavourites()
);
const ReadAlertRules = CreateRevisionCache<AlertRuleView[]>(() => Read.alertRules());
const ReadSettings = CreateRevisionCache<PublicSetting[]>(() => Read.publicSettings());

export function useSession(): SessionSnapshot {
  return useSyncExternalStore(Session.subscribe, Session.getSnapshot, Session.getSnapshot);
}

export function useClients(): ClientView[] {
  return useSyncExternalStore(Session.subscribe, ReadClients, ReadClients);
}

export function useClient(slug: string): ClientView | undefined {
  const Get = useCallback(() => Read.client(slug), [slug]);
  return useSyncExternalStore(Session.subscribe, Get, Get);
}

export function useGroups(): GroupView[] {
  return useSyncExternalStore(Session.subscribe, ReadGroups, ReadGroups);
}

export function useTags(): TagView[] {
  return useSyncExternalStore(Session.subscribe, ReadTags, ReadTags);
}

export function useScripts(): ScriptView[] {
  return useSyncExternalStore(Session.subscribe, ReadScripts, ReadScripts);
}

/**
 * Script executions the server currently knows about, in its own order.
 *
 * Includes settled ones - the server keeps a finished execution so an operator
 * can see what a run did - so anything wanting only live work filters on
 * `Status === 'Pending'`.
 */
export function useScriptExecutions(): ScriptExecutionView[] {
  return useSyncExternalStore(Session.subscribe, ReadExecutions, ReadExecutions);
}

export function useMode(): 'SHOW' | 'EDIT' {
  return useSyncExternalStore(Session.subscribe, Read.mode, Read.mode);
}

export function useAlertsEnabled(): boolean {
  return useSyncExternalStore(Session.subscribe, Read.alertsEnabled, Read.alertsEnabled);
}

/**
 * What this session may do right now.
 *
 * A UI affordance only - the server re-authorises every call. Its job is to let
 * a screen hide a control it cannot use rather than offer it and fail, which
 * during a show is the difference between a considered interface and one that
 * punishes you for trying.
 */
export function useCapabilities(): Capabilities {
  return useSyncExternalStore(Session.subscribe, ReadCapabilities, ReadCapabilities);
}

/**
 * Devices on the network waiting to be adopted, as the server last pushed them.
 *
 * The server sends the list whatever the mode, but adopting needs Edit mode, so
 * the screens that show it check the mode and capabilities themselves.
 */
export function usePendingAdoption(): PendingAdoptionView[] {
  return useSyncExternalStore(Session.subscribe, ReadPending, ReadPending);
}

/** Starred monitoring actions, as the desk's selection bar offers them. */
export function useMonitoringFavourites(): MonitoringActionFavouriteView[] {
  return useSyncExternalStore(Session.subscribe, ReadFavourites, ReadFavourites);
}

/** Alert rules, pushed on every change. */
export function useAlertRules(): AlertRuleView[] {
  return useSyncExternalStore(Session.subscribe, ReadAlertRules, ReadAlertRules);
}

/** The server's display settings that are safe to share with a device. */
export function usePublicSettings(): PublicSetting[] {
  return useSyncExternalStore(Session.subscribe, ReadSettings, ReadSettings);
}
