// The selection verbs for everything that is not a real ShowTrak client.
//
// The desk's context menu offers each entity kind its own section: integrated
// (SDK) clients get their declared remote events, monitors their starred
// actions and Run Checks Now, dummies Reset to Idle, FreeKiosk terminals Poll
// Now and every bulk command the server declares. The rules here are the desk's
// (context-menu-options.ts and monitoring-actions.ts), and the shared one is
// the same as for scripts: offered when ANY selected entity can take it, run
// against only those that can.
//
// Pure, so the matrix can be tested without React Native. The details that are
// not on the pushed ClientView (a monitor's checks, a kiosk's display mode, the
// command and method catalogues) are fetched by the screen and passed in.

import type {
  ClientView,
  FreeKioskCommandDef,
  FreeKioskDisplayMode,
  MonitoringActionFavouriteView,
  MonitoringMethodView,
  MonitoringTargetView,
} from '@showtrak/server-sdk';

import type { Action } from './selection';

export interface BulkContext {
  /** The selected entities, resolved against the live workspace. */
  entities: readonly ClientView[];
  favourites: readonly MonitoringActionFavouriteView[];
  /** Selected monitors' detail, by TargetID. Missing ones are skipped. */
  targets: ReadonlyMap<number, MonitoringTargetView>;
  methods: readonly MonitoringMethodView[];
  /** Selected kiosks' display modes, by bare UUID. Missing reads as webview. */
  kioskModes: ReadonlyMap<string, FreeKioskDisplayMode>;
  kioskCommands: readonly FreeKioskCommandDef[];
  /** The remote script permission: integrated events sit in its category. */
  canRunEvents: boolean;
  /** Monitoring actions are allowed in SHOW mode with their own permission. */
  canRunMonitoringActions: boolean;
  /** EDIT mode and monitoring permission: checks, dummies and kiosks. */
  canManageMonitoring: boolean;
}

// The desk's script palette, indexed by an integrated action's ColourIndex.
const PALETTE = [
  '#e74c3c',
  '#e67e22',
  '#f1c40f',
  '#2ecc71',
  '#3498db',
  '#9b59b6',
  '#bdc3c7',
  '#7f8c8d',
];

function ColourFromIndex(index: number | undefined): string {
  return typeof index === 'number' && PALETTE[index] ? (PALETTE[index] as string) : '#9b59b6';
}

/** The id an rpc channel wants, from a projected entity's scoped UUID. */
export function BareId(uuid: string): string {
  const Colon = uuid.indexOf(':');
  return Colon >= 0 && /^(monitor|dummy|kiosk):/.test(uuid) ? uuid.slice(Colon + 1) : uuid;
}

function Count(count: number, one: string, many: string): string {
  return count === 1 ? one : `${count} ${many}`;
}

export function BuildBulkActions(context: BulkContext): Action[] {
  const Actions: Action[] = [];
  const Entities = context.entities;

  // --- SDK clients: remote events --------------------------------------------
  if (context.canRunEvents) {
    const Catalogue = new Map<string, { label: string; colour: string; uuids: string[] }>();
    for (const Client of Entities) {
      if (String(Client.Type) !== 'client' || !Client.Integrated) continue;
      for (const Event of Client.IntegratedActions || []) {
        if (!Event || !Event.ID) continue;
        const Entry = Catalogue.get(Event.ID) || {
          label: Event.Label || Event.ID,
          colour: ColourFromIndex(Event.ColourIndex),
          uuids: [],
        };
        Entry.uuids.push(Client.UUID);
        Catalogue.set(Event.ID, Entry);
      }
    }
    const Sorted = [...Catalogue.entries()].sort((A, B) => A[1].label.localeCompare(B[1].label));
    for (const [ID, Entry] of Sorted) {
      Actions.push({
        key: `event:${ID}`,
        label: Entry.label,
        icon: 'console-line',
        colour: Entry.colour,
        kind: { type: 'integratedEvent', eventId: ID, uuids: Entry.uuids },
      });
    }
  }

  // --- Monitors ----------------------------------------------------------------
  const MonitorIds = Entities.filter((Entity) => String(Entity.Type) === 'monitor')
    .map((Entity) => Number(BareId(Entity.UUID)))
    .filter((Id) => Number.isFinite(Id));
  if (MonitorIds.length) {
    if (context.canRunMonitoringActions) {
      const Selected = MonitorIds.map((Id) => context.targets.get(Id)).filter(
        (Target): Target is MonitoringTargetView => Boolean(Target)
      );
      for (const Favourite of context.favourites) {
        const Applicable = Selected.filter((Target) =>
          (Target.Checks || []).some((Check) => Check.Method === Favourite.Method)
        ).map((Target) => Number(Target.TargetID));
        if (!Applicable.length) continue;
        const Def = context.methods
          .find((Method) => Method.ID === Favourite.Method)
          ?.Actions?.find((Action_) => Action_.ID === Favourite.ActionID);
        const Destructive = Boolean(Def?.Destructive);
        Actions.push({
          key: `favourite:${Favourite.FavouriteID}`,
          label: Favourite.Label,
          icon: 'star-outline',
          colour: Destructive ? '#e74c3c' : '#9b59b6',
          confirm: Destructive
            ? `${Favourite.Label} on ${Count(Applicable.length, 'this monitor', 'monitors')}?`
            : undefined,
          kind: {
            type: 'monitorAction',
            method: Favourite.Method,
            actionId: Favourite.ActionID,
            params: Favourite.Params || {},
            targetIds: Applicable,
          },
        });
      }
    }
    if (context.canManageMonitoring) {
      Actions.push({
        key: 'run-checks',
        label: 'Run checks now',
        icon: 'refresh',
        colour: '#3498db',
        kind: { type: 'runChecks', targetIds: MonitorIds },
      });
    }
  }

  // --- Dummy clients -------------------------------------------------------------
  const Dummies = Entities.filter((Entity) => String(Entity.Type) === 'dummy').map((Entity) =>
    BareId(Entity.UUID)
  );
  if (Dummies.length && context.canManageMonitoring) {
    Actions.push({
      key: 'reset-dummy',
      label: 'Reset to idle',
      icon: 'restore',
      colour: '#e67e22',
      kind: { type: 'resetDummy', uuids: Dummies },
    });
  }

  // --- FreeKiosk terminals -------------------------------------------------------
  const Kiosks = Entities.filter((Entity) => String(Entity.Type) === 'freekiosk').map((Entity) =>
    BareId(Entity.UUID)
  );
  if (Kiosks.length && context.canManageMonitoring) {
    const Where = Count(Kiosks.length, 'this terminal', 'terminals');
    Actions.push({
      key: 'kiosk-poll',
      label: 'Poll now',
      icon: 'refresh',
      colour: '#3498db',
      kind: { type: 'kioskPoll', uuids: Kiosks },
    });
    // A mode-specific command is offered only when it applies to EVERY selected
    // terminal: the server refuses the rest, so offering it would promise a
    // partial failure.
    const Modes = Kiosks.map((Uuid) => context.kioskModes.get(Uuid) || 'webview');
    for (const Command of context.kioskCommands) {
      if (!Command.Bulk) continue;
      if (Array.isArray(Command.Params) && Command.Params.length) continue;
      if (Command.Modes && !Modes.every((Mode) => Command.Modes!.includes(Mode))) continue;
      Actions.push({
        key: `kiosk:${Command.ID}`,
        label: Command.Label,
        icon: 'tablet-dashboard',
        colour: Command.Destructive ? '#e74c3c' : '#9b59b6',
        confirm: Command.Destructive ? `${Command.Label} on ${Where}?` : undefined,
        kind: { type: 'kioskCommand', commandId: Command.ID, uuids: Kiosks },
      });
    }
  }

  return Actions;
}
