// The details the bulk verbs need that are not on the pushed client list.
//
// A monitor's checks decide which starred actions it can take, and a kiosk's
// display mode decides which commands it can take. Neither is pushed, so they
// are read when the Actions sheet opens, for the selected entities only, and
// the catalogues (check methods, kiosk commands) once per session.

import { useEffect, useMemo, useState } from 'react';
import type {
  ClientView,
  FreeKioskCommandDef,
  FreeKioskDisplayMode,
  MonitoringMethodView,
  MonitoringTargetView,
} from '@showtrak/server-sdk';

import { BareId, BuildBulkActions } from '../lib/bulk-actions';
import type { Action } from '../lib/selection';
import { useCapabilities, useMode, useMonitoringFavourites } from './hooks';
import { Session } from './session';

let Methods: MonitoringMethodView[] | null = null;
let KioskCommands: FreeKioskCommandDef[] | null = null;
let CatalogueFor: unknown = null;

function DisplayModeOf(settings: unknown): FreeKioskDisplayMode {
  const Stored = String((settings as { DisplayMode?: unknown } | null)?.DisplayMode ?? '').trim();
  return Stored === 'external_app' || Stored === 'media_player' ? Stored : 'webview';
}

/** The bulk verbs for a selection; empty until the sheet is open. */
export function useBulkActions(entities: readonly ClientView[], open: boolean): Action[] {
  const Capabilities = useCapabilities();
  const Mode = useMode();
  const Favourites = useMonitoringFavourites();
  const [Targets, SetTargets] = useState<ReadonlyMap<number, MonitoringTargetView>>(new Map());
  const [KioskModes, SetKioskModes] = useState<ReadonlyMap<string, FreeKioskDisplayMode>>(
    new Map()
  );
  const [Loaded, SetLoaded] = useState(0);

  const Monitors = useMemo(
    () =>
      entities
        .filter((Entity) => String(Entity.Type) === 'monitor')
        .map((E) => Number(BareId(E.UUID))),
    [entities]
  );
  const Kiosks = useMemo(
    () =>
      entities.filter((Entity) => String(Entity.Type) === 'freekiosk').map((E) => BareId(E.UUID)),
    [entities]
  );
  const MonitorKey = Monitors.join(',');
  const KioskKey = Kiosks.join(',');

  useEffect(() => {
    if (!open) return;
    const Controller = Session.getController();
    if (!Controller) return;
    let Cancelled = false;
    // Catalogues are per server: drop them when the controller changes.
    if (CatalogueFor !== Controller) {
      CatalogueFor = Controller;
      Methods = null;
      KioskCommands = null;
    }
    void (async () => {
      const [TargetReads, KioskReads] = await Promise.all([
        Promise.all(Monitors.map((Id) => Controller.getMonitoringTarget?.(Id))),
        Promise.all(Kiosks.map((Uuid) => Controller.getFreeKioskTerminal?.(Uuid))),
        Monitors.length && !Methods
          ? Controller.getMonitoringMethods?.().then((R) => {
              if (R?.ok && Array.isArray(R.result)) Methods = R.result;
            })
          : null,
        Kiosks.length && !KioskCommands
          ? Controller.getFreeKioskCommands?.().then((R) => {
              if (R?.ok && Array.isArray(R.result)) KioskCommands = R.result;
            })
          : null,
      ]);
      if (Cancelled) return;
      const NextTargets = new Map<number, MonitoringTargetView>();
      TargetReads.forEach((R) => {
        if (R?.ok && R.result) NextTargets.set(Number(R.result.TargetID), R.result);
      });
      const NextModes = new Map<string, FreeKioskDisplayMode>();
      KioskReads.forEach((R, Index) => {
        if (R?.ok && R.result)
          NextModes.set(Kiosks[Index] as string, DisplayModeOf(R.result.Settings));
      });
      SetTargets(NextTargets);
      SetKioskModes(NextModes);
      SetLoaded((N) => N + 1);
    })();
    return () => {
      Cancelled = true;
    };
    // Keys rather than arrays, so a push that rebuilds the list does not refetch.
  }, [open, MonitorKey, KioskKey]);

  return useMemo(
    () =>
      open
        ? BuildBulkActions({
            entities,
            favourites: Favourites,
            targets: Targets,
            methods: Methods ?? [],
            kioskModes: KioskModes,
            kioskCommands: KioskCommands ?? [],
            canRunEvents: Capabilities.remoteScripts,
            canRunMonitoringActions: Capabilities.monitoringActions,
            canManageMonitoring: Capabilities.monitoringManagement && Mode === 'EDIT',
          })
        : [],
    // Loaded stands in for the module-level catalogues.
    [open, entities, Favourites, Targets, KioskModes, Capabilities, Mode, Loaded]
  );
}
