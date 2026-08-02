// Selection, and the actions it produces.
//
// This is the matrix that decides what an operator can do to a group of machines
// mid-show, so the cases pinned below are the ones where being wrong is either
// dangerous (a verb offered for an entity it cannot possibly work on) or
// maddening (a verb hidden because one wrong thing crept into the selection).

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BuildActions,
  BuildScriptActions,
  SummariseSelection,
  ToggleGroup,
  ToggleSelected,
} from '../../dist-test/selection.js';

const ALL_ON = {
  editMode: true,
  clientManagement: true,
  groupManagement: true,
  monitoringManagement: true,
  alertManagement: true,
  identify: true,
  scripts: true,
  wol: true,
};

const NONE_ON = { ...ALL_ON, identify: false, scripts: false, wol: false };

function Entity(slug, overrides = {}) {
  return { Type: 'client', UUID: `uuid-${slug}`, Slug: slug, Online: true, ...overrides };
}

const SCRIPTS = [
  { ID: 'reboot', Name: 'Reboot', Colour: 0, Confirmation: true },
  { ID: 'ping', Name: 'Ping', Colour: 4 },
];

function Build(clients, selectedSlugs, capabilities = ALL_ON) {
  const Selected = new Set(
    clients.filter((Client) => selectedSlugs.includes(Client.Slug)).map((Client) => Client.UUID)
  );
  return BuildActions({
    summary: SummariseSelection(clients, Selected),
    scripts: SCRIPTS,
    capabilities,
    hasSelection: Selected.size > 0,
    allSelected: Selected.size === clients.length,
  });
}

function Keys(actions) {
  return actions.map((Action) => Action.key);
}

// --- The set itself ----------------------------------------------------------

test('toggling adds then removes, without mutating the original', () => {
  const First = new Set(['a']);
  const Added = ToggleSelected(First, 'b');
  assert.deepEqual([...Added].sort(), ['a', 'b']);
  assert.deepEqual([...First], ['a']);
  assert.deepEqual([...ToggleSelected(Added, 'a')], ['b']);
});

test('a group toggles as a unit — all in, or all out', () => {
  const Members = [Entity('a'), Entity('b')];
  const Selected = ToggleGroup(new Set(), Members);
  assert.equal(Selected.size, 2);
  // Second press clears it rather than being a no-op the operator cannot undo.
  assert.equal(ToggleGroup(Selected, Members).size, 0);
});

test('a partly-selected group fills up rather than emptying', () => {
  // The alternative would clear the one machine the operator had already picked,
  // which is the opposite of what pressing a group header looks like it does.
  const Members = [Entity('a'), Entity('b'), Entity('c')];
  const Partial = new Set(['uuid-a']);
  assert.equal(ToggleGroup(Partial, Members).size, 3);
});

// --- Resolving against the live workspace ------------------------------------

test('a selected entity that has left the workspace drops out', () => {
  // Unadopting a client at the desk while a phone holds it selected must not
  // produce an action addressed to a UUID the server no longer knows.
  const Summary = SummariseSelection([Entity('a')], new Set(['uuid-a', 'uuid-gone']));
  assert.equal(Summary.entities.length, 1);
});

test('monitors, dummies and terminals are not clients', () => {
  const Clients = [
    Entity('pc'),
    Entity('ping', { Type: 'monitor' }),
    Entity('spare', { Type: 'dummy' }),
    Entity('foyer', { Type: 'freekiosk' }),
  ];
  const Summary = SummariseSelection(Clients, new Set(Clients.map((C) => C.UUID)));
  assert.equal(Summary.entities.length, 4);
  assert.deepEqual(
    Summary.clients.map((Client) => Client.Slug),
    ['pc']
  );
});

// --- The action matrix -------------------------------------------------------

test('a selection of only non-clients offers no verbs but still offers selection', () => {
  // Nothing in it can be scripted, identified or woken — offering any of those
  // would be a control that always fails.
  const Clients = [Entity('ping', { Type: 'monitor' })];
  assert.deepEqual(Keys(Build(Clients, ['ping'])), ['clear']);
});

test('a mixed selection still offers the verbs, targeting only the real clients', () => {
  // Hiding Wake-on-LAN because one monitor crept into a selection of twelve
  // machines is the failure mode this rule exists to prevent.
  const Clients = [Entity('pc'), Entity('ping', { Type: 'monitor' })];
  const Actions = Build(Clients, ['pc', 'ping']);
  const Wol = Actions.find((Action) => Action.key === 'wol');
  assert.deepEqual(Wol.kind.targets, ['pc']);
});

test('identify splits by what each machine is already doing', () => {
  // With a mixed selection there is no single state to toggle into, so the two
  // verbs appear side by side rather than one guessing.
  const Clients = [Entity('a'), Entity('b', { Identifying: true })];
  const Actions = Build(Clients, ['a', 'b']);
  assert.deepEqual(Actions.find((Action) => Action.key === 'identify').kind.targets, ['a']);
  assert.deepEqual(Actions.find((Action) => Action.key === 'stop-identify').kind.targets, ['b']);
});

test('a capability that is off removes its verb entirely', () => {
  // Absent rather than disabled: the operator cannot grant themselves a
  // permission, so a greyed control is only noise on a screen used under
  // pressure.
  const Actions = Keys(Build([Entity('a')], ['a'], NONE_ON));
  assert.ok(!Actions.some((Key) => Key.startsWith('script:')));
  assert.ok(!Actions.includes('identify'));
  assert.ok(!Actions.includes('wol'));
});

test('scripts carry the confirmation the desk gives them', () => {
  const Actions = Build([Entity('a')], ['a']);
  assert.match(Actions.find((Action) => Action.key === 'script:reboot').confirm, /Reboot/);
  assert.equal(Actions.find((Action) => Action.key === 'script:ping').confirm, undefined);
});

test('select all disappears once everything is selected', () => {
  const Clients = [Entity('a'), Entity('b')];
  assert.ok(Keys(Build(Clients, ['a'])).includes('select-all'));
  assert.ok(!Keys(Build(Clients, ['a', 'b'])).includes('select-all'));
});

test('an empty selection offers only select all', () => {
  assert.deepEqual(Keys(Build([Entity('a')], [])), ['select-all']);
});

// --- Scripts on their own (the single-client panel) ---------------------------

test('a single client is confirmed by name, not by a count', () => {
  // "Run Restart Client on FOH-PC-01?" is answerable at a glance. "on 1 client"
  // sends the operator back to check which one they were looking at.
  const [Reboot] = BuildScriptActions({
    clients: [Entity('foh', { Nickname: 'FOH Playback' })],
    scripts: SCRIPTS,
    capabilities: ALL_ON,
  });
  assert.match(Reboot.confirm, /on FOH Playback\?$/);
});

test('a nameless client falls back to its hostname, then its slug', () => {
  const ByHost = BuildScriptActions({
    clients: [Entity('foh', { Hostname: 'FOH-PC-01' })],
    scripts: SCRIPTS,
    capabilities: ALL_ON,
  });
  assert.match(ByHost[0].confirm, /on FOH-PC-01\?$/);

  const BySlug = BuildScriptActions({
    clients: [Entity('foh')],
    scripts: SCRIPTS,
    capabilities: ALL_ON,
  });
  assert.match(BySlug[0].confirm, /on foh\?$/);
});

test('several clients are confirmed by count', () => {
  const [Reboot] = BuildScriptActions({
    clients: [Entity('a'), Entity('b')],
    scripts: SCRIPTS,
    capabilities: ALL_ON,
  });
  assert.match(Reboot.confirm, /on 2 clients\?$/);
});

test('no scripts without the permission, and none for nothing', () => {
  assert.deepEqual(
    BuildScriptActions({ clients: [Entity('a')], scripts: SCRIPTS, capabilities: NONE_ON }),
    []
  );
  assert.deepEqual(BuildScriptActions({ clients: [], scripts: SCRIPTS, capabilities: ALL_ON }), []);
});

test('the workspace sheet and the client panel produce the same script entries', () => {
  // One helper behind both, so a script cannot end up a different colour or
  // carry a different confirmation depending on where it was run from.
  const Client = Entity('a', { Nickname: 'Alpha' });
  const Panel = BuildScriptActions({
    clients: [Client],
    scripts: SCRIPTS,
    capabilities: ALL_ON,
  });
  const Sheet = Build([Client], ['a']).filter((Action) => Action.key.startsWith('script:'));
  assert.deepEqual(Sheet, Panel);
});

test('actions address entities by slug, falling back to UUID', () => {
  // The control API takes either, but a slug is what appears in a server log —
  // and an entity with no slug still has to be actionable.
  const Clients = [Entity('named'), { Type: 'client', UUID: 'uuid-bare', Slug: null }];
  const Actions = Build(Clients, ['named']);
  assert.deepEqual(Actions.find((Action) => Action.key === 'wol').kind.targets, ['named']);

  const Bare = BuildActions({
    summary: SummariseSelection(Clients, new Set(['uuid-bare'])),
    scripts: [],
    capabilities: ALL_ON,
    hasSelection: true,
    allSelected: false,
  });
  assert.deepEqual(Bare.find((Action) => Action.key === 'wol').kind.targets, ['uuid-bare']);
});
