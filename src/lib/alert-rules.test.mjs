// The alert-rule editor's rules.
//
// Pinned because the failure is silent: if stored rule -> draft -> payload is
// not stable, opening a rule and pressing Save changes what it does. The desk
// does exactly that (Enabled:true, TriggerConfig:{} on every save); these make
// sure the app does not.

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ActionPhrase,
  CoerceSetting,
  ConfigMetrics,
  ConfigSource,
  DraftOfRule,
  DraftProblems,
  DraftsEqual,
  GroupTriggers,
  IsAudioActionMissing,
  NewAction,
  NewRuleDraft,
  NormalizeRuleScope,
  NormalizeTriggerTypes,
  ParseActionTypes,
  ParseTriggers,
  RulePayload,
  RuleSentence,
  SelectChoices,
  SettingControlFor,
  SettingsForType,
  SwitchActionType,
  TriggerNames,
  UnknownConfigKeys,
  WithConfigMetrics,
  WithConfigSource,
  WithSetting,
} from '../../dist-test/alert-rules.js';
import { NormalizeScope } from '../../dist-test/scope-model.js';

const TRIGGERS = ParseTriggers([
  { ID: 'CLIENT_OFFLINE', Name: 'Client Offline', Summary: 'is offline', Category: 'Status' },
  { ID: 'CLIENT_DEGRADED', Name: 'Client Degraded', Summary: 'is degraded', Category: 'Status' },
  { ID: 'USB_CONNECTED', Name: 'USB Connected', Summary: 'connects a USB device', Category: 'USB' },
  {
    ID: 'FREEKIOSK_METRIC_ALARM',
    Name: 'Metric alarm',
    Summary: 'raises a metric alarm',
    Category: 'Scripts & Kiosks',
  },
]);

const TYPES = ParseActionTypes([
  {
    ID: 'play-sound',
    Name: 'Play Alert Sound',
    Settings: [
      {
        Key: 'Sound',
        Label: 'Sound',
        Type: 'select',
        Default: 'Notification',
        Options: [
          { Value: 'Notification', Label: 'Notification' },
          { Value: 'Alert', Label: 'Alert' },
        ],
        Preview: 'sound',
      },
    ],
  },
  {
    ID: 'osc-trigger',
    Name: 'OSC Trigger',
    Settings: [
      { Key: 'TargetIP', Label: 'Target', Type: 'string', Default: '127.0.0.1' },
      { Key: 'Port', Label: 'Port', Type: 'number', Default: 3333, Min: 1, Max: 65535 },
    ],
  },
  {
    ID: 'play-custom-audio',
    Name: 'Custom',
    Settings: [
      {
        Key: 'AssetID',
        Label: 'Asset',
        Type: 'select',
        Source: 'audio-assets',
        Options: [],
        Default: '',
      },
      { Key: 'AssetLabel', Label: 'Label', Type: 'string', Default: '', Hidden: true },
    ],
  },
  { ID: 'future', Name: 'Future', Settings: [{ Key: 'Weird', Label: 'Weird', Type: 'colour' }] },
]);

const STORED = {
  RuleID: 7,
  Title: 'FOH down',
  Enabled: false,
  TriggerTypes: ['CLIENT_DEGRADED', 'CLIENT_OFFLINE'],
  TriggerConfig: { Source: 'monitor', Future: { a: 1 } },
  Actions: [
    {
      Type: 'osc-trigger',
      Title: 'Cue',
      Settings: { TargetIP: '10.0.0.5', Port: 53000, Extra: 'x' },
    },
  ],
  Scope: { Workspace: false, Groups: [2], Clients: ['monitor:4', 'check:9'], Tags: [] },
};

test('a stored rule round-trips to the same payload: disabled stays disabled, config survives', () => {
  const Draft = DraftOfRule(STORED, TRIGGERS);
  const Payload = RulePayload(Draft);
  assert.equal(Payload.Enabled, false);
  assert.deepEqual(Payload.TriggerConfig, { Source: 'monitor', Future: { a: 1 } });
  assert.deepEqual(Payload.TriggerTypes, ['CLIENT_DEGRADED', 'CLIENT_OFFLINE']);
  assert.deepEqual(Payload.Actions, STORED.Actions);
  assert.deepEqual(Payload.Scope, {
    Workspace: false,
    Groups: [2],
    Clients: ['monitor:4', 'check:9'],
    Tags: [],
  });
  assert.ok(DraftsEqual(Draft, DraftOfRule(STORED, TRIGGERS)));
});

test('the draft is a copy: editing it does not touch the stored rule', () => {
  const Draft = DraftOfRule(STORED, TRIGGERS);
  Draft.Actions[0].Settings.Port = 1;
  Draft.TriggerConfig.Future.a = 2;
  assert.equal(STORED.Actions[0].Settings.Port, 53000);
  assert.equal(STORED.TriggerConfig.Future.a, 1);
});

test('dirty tracking ignores key and trigger order, notices real changes', () => {
  const A = DraftOfRule(STORED, TRIGGERS);
  const B = {
    ...A,
    TriggerTypes: [...A.TriggerTypes].reverse(),
    TriggerConfig: { Future: { a: 1 }, Source: 'monitor' },
  };
  assert.ok(DraftsEqual(A, B));
  assert.ok(!DraftsEqual(A, { ...A, Enabled: true }));
  assert.ok(!DraftsEqual(A, { ...A, TriggerConfig: {} }));
  assert.ok(!DraftsEqual(A, { ...A, Title: 'Other' }));
  assert.ok(DraftsEqual(A, { ...A, Title: ' FOH down ' }));
});

test('triggers are upper-cased, deduped, and dropped when the catalog no longer offers them', () => {
  assert.deepEqual(NormalizeTriggerTypes(['client_offline', 'CLIENT_OFFLINE', 'GONE'], TRIGGERS), [
    'CLIENT_OFFLINE',
  ]);
  assert.deepEqual(NormalizeTriggerTypes('client_offline'), ['CLIENT_OFFLINE']);
  // Without a catalog nothing is dropped (it has not loaded yet).
  assert.deepEqual(NormalizeTriggerTypes(['GONE']), ['GONE']);
});

test('a blank action title is left out, since the server refuses one', () => {
  const Draft = {
    ...NewRuleDraft(TRIGGERS),
    Title: 'x',
    Actions: [{ Type: 'play-sound', Title: '  ', Settings: {} }],
  };
  assert.deepEqual(RulePayload(Draft).Actions, [{ Type: 'play-sound', Settings: {} }]);
});

test('a new rule starts on the first trigger, enabled, with nothing to save yet', () => {
  const Draft = NewRuleDraft(TRIGGERS);
  assert.deepEqual(Draft.TriggerTypes, ['CLIENT_OFFLINE']);
  assert.equal(Draft.Enabled, true);
  assert.deepEqual(DraftProblems(Draft), [
    'Give the rule a name (at least 2 characters).',
    'Add at least one action.',
  ]);
  const Ready = { ...Draft, Title: 'OK', Actions: [NewAction(TYPES[0])] };
  assert.deepEqual(DraftProblems(Ready), []);
  assert.deepEqual(DraftProblems({ ...Ready, TriggerTypes: [] }), ['Choose at least one trigger.']);
  assert.match(DraftProblems({ ...Ready, Title: 'x'.repeat(121) })[0], /too long/);
});

test('settings: defaults fill gaps, stored and unknown keys are kept', () => {
  const Osc = TYPES.find((T) => T.ID === 'osc-trigger');
  assert.deepEqual(SettingsForType(Osc), { TargetIP: '127.0.0.1', Port: 3333 });
  assert.deepEqual(SettingsForType(Osc, { Port: 1, Extra: true }), {
    Port: 1,
    Extra: true,
    TargetIP: '127.0.0.1',
  });
  assert.deepEqual(NewAction(TYPES[0]), {
    Type: 'play-sound',
    Settings: { Sound: 'Notification' },
  });
});

test('switching type starts from the new defaults and keeps the title', () => {
  const Action = { Type: 'osc-trigger', Title: 'Cue', Settings: { Port: 1 } };
  assert.deepEqual(SwitchActionType(Action, TYPES[0]), {
    Type: 'play-sound',
    Title: 'Cue',
    Settings: { Sound: 'Notification' },
  });
  assert.equal(SwitchActionType(Action, TYPES[1]), Action);
});

test('unknown field types fall back by the value they hold', () => {
  const Weird = TYPES.find((T) => T.ID === 'future').Settings[0];
  assert.equal(SettingControlFor(Weird), 'text');
  assert.equal(SettingControlFor(Weird, 5), 'number');
  assert.equal(SettingControlFor(Weird, true), 'switch');
  assert.equal(SettingControlFor({ ...Weird, Hidden: true }), 'hidden');
});

test('values are coerced to the field type', () => {
  const Port = TYPES[1].Settings[1];
  assert.equal(CoerceSetting(Port, '8000'), 8000);
  assert.equal(CoerceSetting(Port, 'abc'), 3333);
  const Numeric = { Key: 'N', Label: 'N', Type: 'select', Options: [{ Value: 1, Label: 'One' }] };
  assert.equal(CoerceSetting(Numeric, '1'), 1);
});

test('audio assets: the label follows the pick, a deleted one stays listed as missing', () => {
  const Custom = TYPES.find((T) => T.ID === 'play-custom-audio');
  const Assets = [{ ID: 'a1', Label: 'Gong', Missing: false }];
  const Next = WithSetting(NewAction(Custom), Custom, 'AssetID', 'a1', Assets);
  assert.deepEqual(Next.Settings, { AssetID: 'a1', AssetLabel: 'Gong' });
  assert.ok(!IsAudioActionMissing(Next, Assets));
  assert.ok(IsAudioActionMissing(Next, []));
  assert.ok(IsAudioActionMissing(NewAction(Custom), Assets));
  assert.deepEqual(SelectChoices(Custom.Settings[0], 'gone', Assets, { AssetLabel: 'Bell' }), [
    { value: 'gone', label: 'Bell (missing)' },
    { value: 'a1', label: 'Gong' },
  ]);
});

test('trigger config: defaults are stored as no key, other keys are kept', () => {
  assert.equal(ConfigSource({}), 'any');
  assert.equal(ConfigSource({ Source: 'Monitor' }), 'monitor');
  assert.deepEqual(WithConfigSource({ Source: 'client', X: 1 }, 'any'), { X: 1 });
  assert.deepEqual(WithConfigSource({}, 'client'), { Source: 'client' });
  assert.deepEqual(WithConfigMetrics({ Metrics: ['a'] }, []), {});
  assert.deepEqual(ConfigMetrics(WithConfigMetrics({}, ['a', 'a', 'b'])), ['a', 'b']);
  assert.deepEqual(UnknownConfigKeys({ Source: 'x', Metrics: [], Other: 1 }), ['Other']);
});

test('words: grouped catalog, trigger names, the desk sentence', () => {
  assert.deepEqual(
    GroupTriggers(TRIGGERS).map((G) => [G.Category, G.Triggers.length]),
    [
      ['Status', 2],
      ['USB', 1],
      ['Scripts & Kiosks', 1],
    ]
  );
  assert.equal(TriggerNames(['CLIENT_OFFLINE', 'USB_CONNECTED'], TRIGGERS), 'Client Offline +1');
  assert.equal(TriggerNames([], TRIGGERS), 'No triggers');
  assert.equal(ActionPhrase('future', 2, 'Future'), 'run 2 Future actions');
  assert.equal(
    RuleSentence(STORED, 'FOH', TRIGGERS, TYPES),
    'When FOH is degraded or is offline, send an OSC message.'
  );
  assert.equal(
    RuleSentence({ TriggerTypes: [], Actions: [] }, 'anything', TRIGGERS, TYPES),
    'When anything fires a trigger, take no actions.'
  );
});

test('the rule scope normaliser answers as scope-model does', () => {
  const Inputs = [
    null,
    { Workspace: 1 },
    {
      Groups: ['2', 0, -1, 2, 'x'],
      Clients: [' monitor:4 ', 'check:9', '', 'monitor:4', null],
      Tags: [0, 3, '3'],
    },
  ];
  for (const Input of Inputs) assert.deepEqual(NormalizeRuleScope(Input), NormalizeScope(Input));
});
