// The bulk verbs must follow the desk's context-menu rules: offered when ANY
// selected entity can take one, run on only those that can.

import assert from 'node:assert/strict';
import test from 'node:test';

import { BareId, BuildBulkActions } from '../../dist-test/bulk-actions.js';
import { MatchesSearch, SearchWords } from '../../dist-test/client-search.js';

const Base = {
  entities: [],
  favourites: [],
  targets: new Map(),
  methods: [],
  kioskModes: new Map(),
  kioskCommands: [],
  canRunEvents: true,
  canRunMonitoringActions: true,
  canManageMonitoring: true,
};

const Monitor = (id) => ({ Type: 'monitor', UUID: `monitor:${id}`, Slug: `m${id}` });
const Target = (id, methods) => ({
  TargetID: id,
  Checks: methods.map((Method, Index) => ({ CheckID: id * 10 + Index, TargetID: id, Method })),
});

test('BareId strips only the projected entity prefixes', () => {
  assert.equal(BareId('monitor:12'), '12');
  assert.equal(BareId('dummy:abc'), 'abc');
  assert.equal(BareId('kiosk:k-1'), 'k-1');
  assert.equal(BareId('7f3c-uuid'), '7f3c-uuid');
});

test('integrated events are unioned and run only on clients that declare them', () => {
  const A = {
    Type: 'client',
    UUID: 'a',
    Integrated: true,
    IntegratedActions: [{ ID: 'go', Label: 'Go', ColourIndex: 4 }],
  };
  const B = {
    Type: 'client',
    UUID: 'b',
    Integrated: true,
    IntegratedActions: [
      { ID: 'go', Label: 'Go' },
      { ID: 'stop', Label: 'Stop' },
    ],
  };
  const C = { Type: 'client', UUID: 'c' };
  const Actions = BuildBulkActions({ ...Base, entities: [A, B, C] });
  assert.deepEqual(
    Actions.map((A_) => [A_.label, A_.kind.uuids]),
    [
      ['Go', ['a', 'b']],
      ['Stop', ['b']],
    ]
  );
  assert.equal(BuildBulkActions({ ...Base, entities: [A], canRunEvents: false }).length, 0);
});

test('a favourite is offered when any selected monitor has its method, and runs on those', () => {
  const Actions = BuildBulkActions({
    ...Base,
    entities: [Monitor(1), Monitor(2)],
    targets: new Map([
      [1, Target(1, ['pjlink'])],
      [2, Target(2, ['ping'])],
    ]),
    favourites: [
      {
        FavouriteID: 5,
        Method: 'pjlink',
        ActionID: 'power_off',
        Params: {},
        Label: 'Projector off',
      },
      { FavouriteID: 6, Method: 'qlab', ActionID: 'go', Params: {}, Label: 'GO' },
    ],
    methods: [{ ID: 'pjlink', Name: 'PJLink', Actions: [{ ID: 'power_off', Destructive: true }] }],
  });
  const Favourite = Actions.find((A) => A.key === 'favourite:5');
  assert.deepEqual(Favourite.kind.targetIds, [1]);
  assert.match(Favourite.confirm, /this monitor/);
  assert.equal(
    Actions.some((A) => A.key === 'favourite:6'),
    false
  );
  assert.deepEqual(Actions.find((A) => A.key === 'run-checks').kind.targetIds, [1, 2]);
});

test('edit-gated verbs disappear without monitoring management', () => {
  const Actions = BuildBulkActions({
    ...Base,
    canManageMonitoring: false,
    entities: [
      Monitor(1),
      { Type: 'dummy', UUID: 'dummy:d1' },
      { Type: 'freekiosk', UUID: 'kiosk:k1' },
    ],
  });
  assert.deepEqual(Actions, []);
});

test('dummies reset by bare uuid', () => {
  const Actions = BuildBulkActions({ ...Base, entities: [{ Type: 'dummy', UUID: 'dummy:d1' }] });
  assert.deepEqual(Actions[0].kind, { type: 'resetDummy', uuids: ['d1'] });
});

test('kiosk commands: bulk only, no params, and in every selected terminal’s mode', () => {
  const Actions = BuildBulkActions({
    ...Base,
    entities: [
      { Type: 'freekiosk', UUID: 'kiosk:k1' },
      { Type: 'freekiosk', UUID: 'kiosk:k2' },
    ],
    kioskModes: new Map([
      ['k1', 'webview'],
      ['k2', 'media_player'],
    ]),
    kioskCommands: [
      { ID: 'reload', Label: 'Reload', Group: 'x', Bulk: true, Modes: ['webview'] },
      { ID: 'reboot', Label: 'Reboot', Group: 'x', Bulk: true, Destructive: true },
      { ID: 'url', Label: 'Open URL', Group: 'x', Bulk: true, Params: [{}] },
      { ID: 'shot', Label: 'Screenshot', Group: 'x' },
    ],
  });
  assert.deepEqual(
    Actions.map((A) => A.key),
    ['kiosk-poll', 'kiosk:reboot']
  );
  assert.match(Actions[1].confirm, /2 terminals/);
  assert.deepEqual(Actions[1].kind.uuids, ['k1', 'k2']);
});

test('search needs every word to match somewhere', () => {
  const Client = {
    Type: 'client',
    UUID: 'u',
    Nickname: 'FOH Projector 2',
    Hostname: 'pc-12',
    IP: '10.0.0.5',
    Slug: 'foh-proj',
  };
  assert.equal(MatchesSearch(Client, SearchWords('foh proj')), true);
  assert.equal(MatchesSearch(Client, SearchWords('10.0.0')), true);
  assert.equal(MatchesSearch(Client, SearchWords('stage')), false);
  assert.equal(MatchesSearch(Client, SearchWords('stage'), 'Stage Left'), true);
  assert.equal(MatchesSearch(Client, SearchWords('lx'), null, ['lx-rig']), true);
  assert.equal(MatchesSearch(Client, SearchWords('  ')), true);
});
