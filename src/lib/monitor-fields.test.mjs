// The monitor editor's field rules, against the shapes the server really
// sends (trimmed from a live GetMonitoringMethods): the desk and the phone must
// show the same fields and send the same payloads.

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AddListItem,
  ChannelChoices,
  ChecksForSave,
  DraftFromCheck,
  FailureThresholdOptions,
  FieldValues,
  FieldVisible,
  GroupMethods,
  MissingRequired,
  NewCheckDraft,
  SettingsPayload,
  SplitFields,
  TargetPayload,
  ThresholdFromPicker,
  ToggleChannel,
  ValidateCheck,
  ValidateTarget,
} from '../../dist-test/monitor-fields.js';

const PING = {
  ID: 'ping',
  Name: 'Ping (ICMP)',
  Group: 'Web Services',
  UsesAddress: true,
  SupportsLatencyThreshold: true,
  Settings: [
    {
      Key: 'Timeout',
      Label: 'Timeout (ms)',
      Type: 'number',
      Default: 2000,
      Min: 200,
      Max: 30000,
      Advanced: true,
    },
  ],
};

const TASCAM = {
  ID: 'tascam-mx8a',
  Name: 'TASCAM MX-8A',
  Group: 'Sound',
  Settings: [
    {
      Key: 'Port',
      Label: 'Control port',
      Type: 'number',
      Default: 54726,
      Min: 1,
      Max: 65535,
      Required: true,
    },
    { Key: 'Password', Label: 'Password', Type: 'string', Default: '', Sensitive: true },
    { Key: 'CheckMutes', Label: 'Check mutes', Type: 'boolean', Default: false },
    {
      Key: 'MonitoredInputs',
      Label: 'Inputs',
      Type: 'channels',
      Groups: [
        {
          Prefix: 'in',
          Label: 'Inputs',
          Count: 8,
          ItemDefault: 'Channel {n}',
          NamesKey: 'InputLabels',
        },
      ],
      Default: [],
      VisibleWhen: { Key: 'CheckMutes', Equals: true },
    },
    {
      Key: 'InputLabels',
      Label: 'Input names',
      Type: 'names',
      Count: 8,
      ItemDefault: 'Channel {n}',
      Default: [],
    },
  ],
};

const QLAB = {
  ID: 'qlab5',
  Name: 'QLab 5',
  Group: 'Show Control',
  Settings: [
    {
      Key: 'Version',
      Label: 'Version',
      Type: 'select',
      Default: '3',
      Options: [{ value: '1', label: 'v1' }, '2c', { value: '3' }],
    },
    {
      Key: 'Community',
      Label: 'Community',
      Type: 'string',
      VisibleWhen: { Key: 'Version', In: ['1', '2c'] },
    },
    {
      Key: 'Both',
      Label: 'Both',
      Type: 'string',
      VisibleWhen: [
        { Key: 'Version', Equals: '3' },
        { Key: 'Cues', Equals: '1,2' },
      ],
    },
    { Key: 'Cues', Label: 'Cues', Type: 'list', ItemType: 'number', Default: [] },
  ],
};

test('check types group in the desk order, unknown groups last', () => {
  const Groups = GroupMethods([
    PING,
    TASCAM,
    QLAB,
    { ID: 'x', Name: 'X', Group: 'Brand New' },
    { ID: 'y', Name: 'Y' },
  ]);
  assert.deepEqual(
    Groups.map((Group) => Group.group),
    ['Show Control', 'Sound', 'Web Services', 'Other', 'Brand New']
  );
});

test('field values fill from storage, else defaults, and drop undeclared keys', () => {
  const Values = FieldValues(TASCAM, {
    Port: '1234',
    Stray: 1,
    MonitoredInputs: ['3', 'in:1', 'in:9'],
  });
  assert.equal(Values.Port, 1234);
  assert.equal(Values.Password, '');
  assert.equal(Values.CheckMutes, false);
  assert.deepEqual(
    Values.MonitoredInputs,
    ['in:1', 'in:3'],
    'bare numbers map, unknowns drop, order kept'
  );
  assert.equal(Values.InputLabels.length, 8);
  assert.equal('Stray' in Values, false);
  const Q = FieldValues(QLAB, { Version: 'nope' });
  assert.equal(Q.Version, '3', 'an invalid select falls back to its default');
});

test('VisibleWhen compares as strings: Equals, In, and all-of lists', () => {
  const [, Community, Both] = QLAB.Settings;
  assert.equal(FieldVisible(Community, { Version: '2c' }), true);
  assert.equal(FieldVisible(Community, { Version: '3' }), false);
  assert.equal(FieldVisible(Both, { Version: '3', Cues: ['1', '2'] }), true);
  assert.equal(FieldVisible(Both, { Version: '3', Cues: ['1'] }), false);
  assert.equal(FieldVisible(TASCAM.Settings[3], { CheckMutes: true }), true);
  assert.equal(FieldVisible(TASCAM.Settings[3], { CheckMutes: false }), false);
});

test('advanced fields split off', () => {
  const { basic, advanced } = SplitFields(PING);
  assert.equal(basic.length, 0);
  assert.equal(advanced[0].Key, 'Timeout');
});

test('list entries are trimmed, numbers checked, duplicates ignored', () => {
  const Cues = QLAB.Settings[3];
  assert.deepEqual(AddListItem(Cues, ['1'], ' 2 ').list, ['1', '2']);
  assert.deepEqual(AddListItem(Cues, ['1'], '1.0').list, ['1']);
  assert.equal(AddListItem(Cues, [], 'abc').error, 'Enter a number.');
});

test('channel boxes are named from their names field', () => {
  const Field = TASCAM.Settings[3];
  const [Group] = ChannelChoices(Field, { InputLabels: ['Kick', '', 'Vox'] });
  assert.equal(Group.items[0].name, 'Kick');
  assert.equal(Group.items[1].name, 'Channel 2');
  assert.equal(Group.items.length, 8);
  assert.deepEqual(ToggleChannel(Field, ['in:3'], 'in:1'), ['in:1', 'in:3']);
  assert.deepEqual(ToggleChannel(Field, ['in:1', 'in:3'], 'in:1'), ['in:3']);
});

test('required fields count only while visible', () => {
  assert.deepEqual(MissingRequired(TASCAM, { ...FieldValues(TASCAM, {}), Port: null }), [
    'Control port',
  ]);
  assert.deepEqual(MissingRequired(TASCAM, FieldValues(TASCAM, {})), []);
});

test('settings payloads clamp numbers and default empty ones', () => {
  const Out = SettingsPayload(PING, { Timeout: 50 });
  assert.deepEqual(Out, { Timeout: 200 });
  assert.deepEqual(SettingsPayload(PING, { Timeout: null }), { Timeout: 2000 });
  const T = SettingsPayload(TASCAM, FieldValues(TASCAM, { Password: 'secret' }));
  assert.equal(T.Password, 'secret');
  assert.deepEqual(T.MonitoredInputs, []);
});

test('a check needs an address only when its type uses one', () => {
  const Draft = NewCheckDraft(PING);
  assert.equal(Draft.Method, 'ping');
  assert.match(ValidateCheck(Draft, PING), /address/);
  assert.equal(ValidateCheck({ ...Draft, Address: '10.0.0.1' }, PING), null);
  assert.equal(ValidateCheck(Draft, { ...PING, UsesAddress: false }), null);
});

test('saving one check sends every check, others untouched, Sensitive values kept', () => {
  const Stored = [
    {
      CheckID: 1,
      Name: 'Ping',
      Address: '10.0.0.1',
      Method: 'ping',
      Settings: { Timeout: 2000 },
      DegradedThresholdMs: 0,
      FailureThreshold: null,
    },
    {
      CheckID: 2,
      Name: 'Desk',
      Address: '10.0.0.2',
      Method: 'tascam-mx8a',
      Settings: { Password: 'hunter2', Port: 54726 },
      DegradedThresholdMs: 50,
      FailureThreshold: 3,
    },
  ];
  const Edited = { ...DraftFromCheck(Stored[0]), Name: 'Renamed' };
  const Out = ChecksForSave(Stored, { edit: Edited, method: PING });
  assert.equal(Out.length, 2);
  assert.equal(Out[0].Name, 'Renamed');
  assert.equal(Out[0].CheckID, 1);
  assert.deepEqual(Out[1], {
    CheckID: 2,
    Name: 'Desk',
    Address: '10.0.0.2',
    Method: 'tascam-mx8a',
    DegradedThresholdMs: 50,
    FailureThreshold: 3,
    Settings: { Password: 'hunter2', Port: 54726 },
  });
  const Added = ChecksForSave(Stored, {
    edit: { ...NewCheckDraft(PING), Address: 'x' },
    method: PING,
  });
  assert.equal(Added.length, 3);
  assert.equal('CheckID' in Added[2], false);
  const Removed = ChecksForSave(Stored, { remove: 1 });
  assert.deepEqual(
    Removed.map((Check) => Check.CheckID),
    [2]
  );
  const Vanished = ChecksForSave([Stored[1]], { edit: Edited, method: PING });
  assert.equal(Vanished.length, 2);
  assert.equal('CheckID' in Vanished[1], false, 'a check deleted meanwhile is re-added as new');
});

test('monitor payloads clamp the interval and send the slug only when changed', () => {
  const Draft = {
    Nickname: ' Rack ',
    Interval: 1000,
    GroupID: null,
    FailureThreshold: 3,
    Slug: 'Rack',
  };
  assert.match(ValidateTarget(Draft), /3 and 300/);
  const Out = TargetPayload(Draft, 'Rack');
  assert.deepEqual(Out, { Nickname: 'Rack', Interval: 3000, GroupID: null, FailureThreshold: 3 });
  assert.equal(TargetPayload({ ...Draft, Slug: 'New' }, 'Rack').Slug, 'New');
  assert.equal('Checks' in Out, false, 'a settings save never touches the checks');
});

test('failure threshold picker: 0 inherits', () => {
  const Options = FailureThresholdOptions('Default', 2);
  assert.equal(Options.length, 11);
  assert.equal(Options[0].label, 'Default (2 failures in a row)');
  assert.equal(FailureThresholdOptions('Monitor default', null)[0].label, 'Monitor default');
  assert.equal(ThresholdFromPicker(0), null);
  assert.equal(ThresholdFromPicker(4), 4);
});

test('the Default label names what it inherits when that can be known', async () => {
  const { InheritedThreshold } = await import('../../dist-test/monitor-fields.js');
  const Checks = [
    { FailureThreshold: 5, EffectiveFailureThreshold: 5 },
    { FailureThreshold: null, EffectiveFailureThreshold: 2 },
  ];
  assert.equal(InheritedThreshold({ FailureThreshold: null, Checks }, 'monitor'), 2);
  assert.equal(InheritedThreshold({ FailureThreshold: null, Checks }, 'check'), 2);
  assert.equal(InheritedThreshold({ FailureThreshold: 3, Checks }, 'check'), 3);
  assert.equal(InheritedThreshold({ FailureThreshold: 3, Checks }, 'monitor'), null);
  assert.equal(InheritedThreshold(null, 'check'), null);
});
