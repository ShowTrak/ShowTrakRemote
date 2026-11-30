// The client editor's rules must match the server's validator and the desk's
// editor, so what this app refuses the server would refuse too - and what it
// sends never reverts a field the operator did not touch.

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BuildClientUpdate,
  BuildUnassignedRequest,
  BuildVariablesUpdate,
  DraftFromRecord,
  GraceLabel,
  GraceOptions,
  MacsFromClient,
  NormaliseMac,
  ValidateDraft,
} from '../../dist-test/client-edit.js';

const RECORD = {
  Nickname: 'FOH Playback',
  Hostname: 'FOH-PC-01',
  Slug: 'foh-playback',
  GroupID: 2,
  RunOnLaunchScriptID: null,
  RunOnLaunchDelaySeconds: null,
  OfflineGraceSeconds: null,
  Integrated: false,
};

test('an untouched draft sends nothing', () => {
  assert.equal(BuildClientUpdate(DraftFromRecord(RECORD), RECORD), null);
});

test('only changed fields travel', () => {
  const Draft = { ...DraftFromRecord(RECORD), Nickname: 'FOH Main' };
  assert.deepEqual(BuildClientUpdate(Draft, RECORD), { Nickname: 'FOH Main' });
});

test('a field changed at the desk meanwhile is not reverted', () => {
  // The editor opened on group 2; the desk then moved it to group 5. Renaming
  // here must not move it back.
  const Draft = { ...DraftFromRecord(RECORD), Nickname: 'FOH Main' };
  const Now = { ...RECORD, GroupID: 5 };
  assert.deepEqual(BuildClientUpdate(Draft, RECORD, Now), { Nickname: 'FOH Main' });
});

test('a change the desk already made is not sent again', () => {
  const Draft = { ...DraftFromRecord(RECORD), Nickname: 'FOH Main' };
  const Now = { ...RECORD, Nickname: 'FOH Main' };
  assert.equal(BuildClientUpdate(Draft, RECORD, Now), null);
});

test('an emptied nickname falls back to the hostname', () => {
  const Draft = { ...DraftFromRecord(RECORD), Nickname: '  ' };
  assert.deepEqual(BuildClientUpdate(Draft, RECORD), { Nickname: 'FOH-PC-01' });
});

test('group and grace can be cleared to null', () => {
  const Record = { ...RECORD, OfflineGraceSeconds: 4 };
  const Draft = { ...DraftFromRecord(Record), GroupID: null, OfflineGraceSeconds: null };
  assert.deepEqual(BuildClientUpdate(Draft, Record), { GroupID: null, OfflineGraceSeconds: null });
});

test('zero grace is a value, not "use default"', () => {
  const Draft = { ...DraftFromRecord(RECORD), OfflineGraceSeconds: 0 };
  assert.deepEqual(BuildClientUpdate(Draft, RECORD), { OfflineGraceSeconds: 0 });
  assert.equal(GraceLabel(0), 'Offline immediately');
  assert.equal(GraceLabel(null), 'Use default');
  assert.equal(GraceLabel(1), '1 second');
  assert.equal(GraceOptions().length, 12);
});

test('the launch script and its delay travel together', () => {
  const Draft = { ...DraftFromRecord(RECORD), RunOnLaunchScriptID: 'start-show' };
  assert.deepEqual(BuildClientUpdate(Draft, RECORD), {
    RunOnLaunchScriptID: 'start-show',
    RunOnLaunchDelaySeconds: 10,
  });
  const Set = { ...RECORD, RunOnLaunchScriptID: 'start-show', RunOnLaunchDelaySeconds: 10 };
  // Changing only the delay still sends the script, so the server checks the minimum.
  const Delay = { ...DraftFromRecord(Set), RunOnLaunchDelaySeconds: '30' };
  assert.deepEqual(BuildClientUpdate(Delay, Set), {
    RunOnLaunchScriptID: 'start-show',
    RunOnLaunchDelaySeconds: 30,
  });
  const None = { ...DraftFromRecord(Set), RunOnLaunchScriptID: null };
  assert.deepEqual(BuildClientUpdate(None, Set), {
    RunOnLaunchScriptID: null,
    RunOnLaunchDelaySeconds: null,
  });
});

test('launch fields never travel for an SDK client', () => {
  const Integrated = { ...RECORD, Integrated: true };
  const Draft = { ...DraftFromRecord(Integrated), RunOnLaunchScriptID: 'x', Nickname: 'App' };
  assert.deepEqual(BuildClientUpdate(Draft, Integrated), { Nickname: 'App' });
  assert.deepEqual(ValidateDraft({ ...Draft, RunOnLaunchDelaySeconds: '1' }, true), {});
});

test('validation mirrors the server', () => {
  const Base = DraftFromRecord(RECORD);
  assert.deepEqual(ValidateDraft(Base, false), {});
  assert.ok(ValidateDraft({ ...Base, Slug: 'has space' }, false).Slug);
  assert.ok(ValidateDraft({ ...Base, Slug: '' }, false).Slug);
  assert.ok(ValidateDraft({ ...Base, Slug: 'x'.repeat(65) }, false).Slug);
  assert.ok(ValidateDraft({ ...Base, Nickname: 'x'.repeat(65) }, false).Nickname);
  assert.ok(ValidateDraft({ ...Base, OfflineGraceSeconds: 11 }, false).OfflineGraceSeconds);
  const Script = { ...Base, RunOnLaunchScriptID: 'start-show' };
  assert.ok(
    ValidateDraft({ ...Script, RunOnLaunchDelaySeconds: '9' }, false).RunOnLaunchDelaySeconds
  );
  assert.ok(
    ValidateDraft({ ...Script, RunOnLaunchDelaySeconds: '' }, false).RunOnLaunchDelaySeconds
  );
  assert.deepEqual(ValidateDraft({ ...Script, RunOnLaunchDelaySeconds: '10' }, false), {});
  // A delay without a script is not checked: it is not sent.
  assert.deepEqual(ValidateDraft({ ...Base, RunOnLaunchDelaySeconds: '1' }, false), {});
});

test('variables: only changes travel, and an emptied value inherits (null)', () => {
  const Rows = [
    { VariableID: 1, Value: null },
    { VariableID: 2, Value: 'stage' },
    { VariableID: 3, Value: 'keep' },
  ];
  assert.deepEqual(BuildVariablesUpdate(Rows, { 1: 'set', 2: '', 3: 'keep' }), {
    1: 'set',
    2: null,
  });
  assert.equal(BuildVariablesUpdate(Rows, { 1: '', 3: 'keep' }), null);
});

test('MAC addresses normalise to the server form', () => {
  assert.equal(NormaliseMac('aa-bb-cc-dd-ee-ff'), 'AA:BB:CC:DD:EE:FF');
  assert.equal(NormaliseMac('aabb.ccdd.eeff'), 'AA:BB:CC:DD:EE:FF');
  assert.equal(NormaliseMac('AA:BB:CC:DD:EE'), null);
  assert.equal(NormaliseMac('GG:BB:CC:DD:EE:FF'), null);
  assert.equal(NormaliseMac(null), null);
});

test('addresses from the client skip internal, zero and listed MACs', () => {
  const Client = {
    MacAddresses: [{ MacAddress: '3a:3f:a9:71:0e:28' }],
    NetworkInterfaces: [
      { name: 'lo0', addresses: [{ mac: '00:00:00:00:00:00', internal: true }] },
      { name: 'en0', addresses: [{ mac: '3A:3F:A9:71:0E:28', internal: false }] },
      {
        name: 'awdl0',
        addresses: [
          { mac: '52:b6:96:75:6c:5e', internal: false },
          { mac: '52:B6:96:75:6C:5E', internal: false },
        ],
      },
      { name: 'utun0', addresses: [{ mac: '00:00:00:00:00:00', internal: false }] },
    ],
    NetworkStatus: {
      Interfaces: [
        { Name: 'llw0', MAC: '52:B6:96:75:6C:5E', Internal: false },
        { Name: 'en5', MAC: 'AC:DE:48:00:11:22', Internal: false },
        { Name: 'lo0', MAC: null, Internal: true },
      ],
    },
  };
  assert.deepEqual(MacsFromClient(Client), [
    { mac: '52:B6:96:75:6C:5E', interfaceName: 'awdl0' },
    { mac: 'AC:DE:48:00:11:22', interfaceName: 'en5' },
  ]);
  assert.deepEqual(MacsFromClient({}), []);
});

test('unassigned slots: a name and 1–64 of them', () => {
  assert.deepEqual(BuildUnassignedRequest(' Stage PC ', '4'), {
    payload: { Name: 'Stage PC', Count: 4 },
  });
  assert.ok('error' in BuildUnassignedRequest('', '4'));
  assert.ok('error' in BuildUnassignedRequest('x'.repeat(65), '4'));
  assert.ok('error' in BuildUnassignedRequest('Stage', '0'));
  assert.ok('error' in BuildUnassignedRequest('Stage', '65'));
  assert.ok('error' in BuildUnassignedRequest('Stage', '2.5'));
});
