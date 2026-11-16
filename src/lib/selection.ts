// Selection, and what can be done with one.
//
// The Web UI's workflow: pick the machines, then pick the verb. That ordering is
// the right one for a phone as well — the operator already knows which racks
// they mean, and making them repeat a per-client action six times is how a
// two-minute job becomes a five-minute one during a changeover.
//
// The rules for WHICH verbs appear come straight from the desktop's context menu
// (ShowTrakServer's wire-context-menu.ts). Two of them are worth naming because
// they are easy to get subtly wrong:
//
//   An action is offered when it applies to ANY selected entity, and runs
//   against only the compatible subset. Hiding Wake-on-LAN because one monitor
//   crept into a selection of twelve clients would be maddening.
//
//   Monitors, dummy clients and FreeKiosk terminals are not machines. They have
//   no agent to identify, no NIC to wake and nothing to run a script on, so they
//   are filtered out of every action rather than being offered one that fails.
//
// Pure and free of React, so the whole matrix can be tested directly.

import {
  ResolveScriptTargets,
  ScriptConfirmation,
  type Capabilities,
  type ClientView,
  type ScriptView,
  type TagView,
} from '@showtrak/server-sdk';

/** Toggle one entity in a selection, returning a new set. */
export function ToggleSelected(selected: ReadonlySet<string>, uuid: string): Set<string> {
  const Next = new Set(selected);
  if (!Next.delete(uuid)) Next.add(uuid);
  return Next;
}

/**
 * Select or deselect a whole group in one go — the desktop's SelectByGroup.
 *
 * Selects the lot unless they are ALREADY all selected, in which case it clears
 * them. One control that means "this group" in both directions, rather than two
 * that the operator has to choose between.
 */
export function ToggleGroup(
  selected: ReadonlySet<string>,
  members: readonly ClientView[]
): Set<string> {
  const Next = new Set(selected);
  const AllIn = members.length > 0 && members.every((Member) => Next.has(Member.UUID));
  for (const Member of members) {
    if (AllIn) Next.delete(Member.UUID);
    else Next.add(Member.UUID);
  }
  return Next;
}

/** Only real ShowTrak clients run an agent, own a NIC, or answer a script. */
export function IsRealClient(client: ClientView): boolean {
  return String(client.Type) === 'client';
}

export interface SelectionSummary {
  /** Everything selected that is still in the workspace. */
  entities: ClientView[];
  /** The subset that is a real client — the only kind any action applies to. */
  clients: ClientView[];
  /** Real clients not currently drawing an identify overlay. */
  identifiable: ClientView[];
  /** Real clients currently drawing one, so it can be called off. */
  identifying: ClientView[];
}

/**
 * Resolve a set of UUIDs against the live workspace.
 *
 * Resolving rather than trusting the set is deliberate: a client can be
 * unadopted at the desk while it sits in a phone's selection, and acting on a
 * UUID that no longer exists produces an error the operator cannot explain.
 * Anything that has gone simply drops out.
 */
export function SummariseSelection(
  clients: readonly ClientView[],
  selected: ReadonlySet<string>
): SelectionSummary {
  const Entities = clients.filter((Client) => selected.has(Client.UUID));
  const Real = Entities.filter(IsRealClient);
  return {
    entities: Entities,
    clients: Real,
    identifiable: Real.filter((Client) => !Client.Identifying),
    identifying: Real.filter((Client) => Client.Identifying),
  };
}

/** What an action does when tapped, addressed by slug. */
export type ActionKind =
  | { type: 'script'; scriptId: string; targets: string[] }
  | { type: 'identify'; targets: string[] }
  | { type: 'stopIdentify'; targets: string[] }
  | { type: 'wol'; targets: string[] }
  // The other entity kinds' verbs; see ./bulk-actions. Addressed by the ids
  // their rpc channels take rather than by slug.
  | { type: 'integratedEvent'; eventId: string; uuids: string[] }
  | {
      type: 'monitorAction';
      method: string;
      actionId: string;
      params: Record<string, unknown>;
      targetIds: number[];
    }
  | { type: 'runChecks'; targetIds: number[] }
  | { type: 'resetDummy'; uuids: string[] }
  | { type: 'kioskPoll'; uuids: string[] }
  | { type: 'kioskCommand'; commandId: string; uuids: string[] }
  | { type: 'selectAll' }
  | { type: 'clear' };

export interface Action {
  key: string;
  label: string;
  /** MaterialCommunityIcons name. The desktop uses Bootstrap Icons; these are the analogues. */
  icon: string;
  /** Tint, matching the colour the desktop's context menu gives the same verb. */
  colour: string;
  /** Ask first. Broad or destructive verbs, and any script that asks on the desk. */
  confirm?: string;
  /**
   * The desk's Critical confirmation: the question names every target and the
   * button reads as destructive, so it is never confirmed on reflex.
   */
  critical?: boolean;
  kind: ActionKind;
}

// The desktop's eight-colour script palette, in its own order.
const SCRIPT_PALETTE = [
  '#e74c3c',
  '#e67e22',
  '#f1c40f',
  '#2ecc71',
  '#3498db',
  '#9b59b6',
  '#bdc3c7',
  '#7f8c8d',
];

function ScriptColour(index?: number): string {
  if (typeof index !== 'number' || index < 0 || index >= SCRIPT_PALETTE.length) return '#bdc3c7';
  return SCRIPT_PALETTE[index] as string;
}

/** Address an entity the way the control API does: slug first, UUID as fallback. */
function Target(client: ClientView): string {
  return client.Slug || client.UUID;
}

function Plural(count: number): string {
  return `${count} ${count === 1 ? 'client' : 'clients'}`;
}

/**
 * The runnable scripts for a set of clients.
 *
 * Shared by the workspace's Actions sheet and the single-client panel, so a
 * script carries the same colour, the same confirmation and the same wording
 * wherever it is run from — the operator should not have to work out whether
 * "Restart Client" from one screen is the same thing as from the other.
 *
 * Targeted exactly as the desk's context menu targets them, through the SDK's
 * copy of its rules: a script is offered when it is enabled, supports the OS of
 * ANY selected client and its whitelist admits that client, and it runs on that
 * admitted subset only. A script nothing in the selection can run is not
 * offered at all. `tags` expands a tag-based whitelist.
 *
 * Named per target when there is exactly one, because "Run Restart Client on
 * FOH-PC-01?" is a question an operator can answer at a glance and "on 1 client"
 * is one they have to go back and check. A Critical script names every target,
 * as the desk's red confirmation does.
 */
export function BuildScriptActions({
  clients,
  scripts,
  tags,
  capabilities,
}: {
  clients: readonly ClientView[];
  scripts: readonly ScriptView[];
  tags: readonly TagView[];
  capabilities: Capabilities;
}): Action[] {
  if (!capabilities.scripts || clients.length === 0) return [];

  const Actions: Action[] = [];
  for (const Script of scripts) {
    const Admitted = ResolveScriptTargets(Script, clients, tags);
    if (!Admitted.length) continue;
    const Name = Script.Name || Script.ID;
    const Level = ScriptConfirmation(Script);
    const Where =
      Admitted.length === 1 ? Label(Admitted[0] as ClientView) : Plural(Admitted.length);
    Actions.push({
      key: `script:${Script.ID}`,
      label: Name,
      icon: 'console',
      colour: ScriptColour(Script.Colour),
      confirm:
        Level === 'Critical' && Admitted.length > 1
          ? `Run “${Name}” on ${Where}?\n\n${Admitted.map(Label).join('\n')}`
          : Level !== 'None'
            ? `Run “${Name}” on ${Where}?`
            : undefined,
      ...(Level === 'Critical' ? { critical: true } : {}),
      kind: { type: 'script', scriptId: Script.ID, targets: Admitted.map(Target) },
    });
  }
  return Actions;
}

/** What an operator calls a client: its nickname, then hostname, then slug. */
function Label(client: ClientView): string {
  return (client.Nickname || '').trim() || (client.Hostname || '').trim() || Target(client);
}

/**
 * Build the action list for a selection.
 *
 * Capabilities gate whole verbs, and they are a UI affordance only — the server
 * re-authorises every call regardless. Their job is to keep a control that
 * cannot work off a screen an operator is using under pressure.
 */
export function BuildActions({
  summary,
  scripts,
  tags,
  capabilities,
  hasSelection,
  allSelected,
  bulk = [],
}: {
  summary: SelectionSummary;
  scripts: readonly ScriptView[];
  tags: readonly TagView[];
  capabilities: Capabilities;
  hasSelection: boolean;
  /** Whether every selectable entity is already in the selection. */
  allSelected: boolean;
  /** The other entity kinds' verbs, from BuildBulkActions. Placed before the selection rows. */
  bulk?: readonly Action[];
}): Action[] {
  const Clients = summary.clients;
  const Actions: Action[] = BuildScriptActions({
    clients: Clients,
    scripts,
    tags,
    capabilities,
  });

  // --- Identify --------------------------------------------------------------
  // Split rather than toggled, exactly as the desktop splits it: with a mixed
  // selection there is no single "other" state to toggle into, and a control
  // that guesses would stop the identify the operator just started.
  if (capabilities.identify && summary.identifiable.length > 0) {
    Actions.push({
      key: 'identify',
      label: summary.identifiable.length === 1 ? 'Identify client' : 'Identify clients',
      icon: 'access-point',
      colour: '#2ecc71',
      kind: { type: 'identify', targets: summary.identifiable.map(Target) },
    });
  }

  if (capabilities.identify && summary.identifying.length > 0) {
    Actions.push({
      key: 'stop-identify',
      label: 'Stop identifying',
      icon: 'close-circle-outline',
      colour: '#f1c40f',
      kind: { type: 'stopIdentify', targets: summary.identifying.map(Target) },
    });
  }

  // --- Power -----------------------------------------------------------------
  if (capabilities.wol && Clients.length > 0) {
    Actions.push({
      key: 'wol',
      label: 'Wake on LAN',
      icon: 'power',
      colour: '#2ecc71',
      kind: { type: 'wol', targets: Clients.map(Target) },
    });
  }

  Actions.push(...bulk);

  // --- Selection itself ------------------------------------------------------
  if (!allSelected) {
    Actions.push({
      key: 'select-all',
      label: 'Select all',
      icon: 'checkbox-multiple-marked-outline',
      colour: '#3498db',
      kind: { type: 'selectAll' },
    });
  }

  if (hasSelection) {
    Actions.push({
      key: 'clear',
      label: 'Clear selection',
      icon: 'close',
      colour: '#e74c3c',
      kind: { type: 'clear' },
    });
  }

  return Actions;
}
