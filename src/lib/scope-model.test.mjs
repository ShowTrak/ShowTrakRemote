// The scope model.
//
// A scope decides which machines an alert watches and which machines carry a
// tag. The cases pinned here are the ones where being wrong is silent: a scope
// that changes merely because an editor was opened and saved, a dummy that
// never matches because its id was stored prefixed, a tag cycle that hangs the
// picker.

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BuildScopeModel,
  CollapseSelection,
  EntitiesFromClientViews,
  GroupSelectionState,
  IsScopeEmpty,
  NormalizeScope,
  ResolveCoveredIDs,
  ResolveDirectSelection,
  ResolveTagCoverage,
  ScopeCoversEntity,
  ScopeMembershipKindFor,
  ScopedIDForClientView,
  ScopesEqual,
  SetScopeClient,
  SummarizeScope,
  ToggleScopeEntity,
  ToggleScopeGroup,
  ToggleScopeTag,
  ToggleScopeWorkspace,
  UnknownScopeParts,
  WorkspaceSelectionState,
} from '../../dist-test/scope-model.js';

const Views = [
  { Type: 'client', UUID: 'aaa', Nickname: 'FOH', Hostname: 'foh-mac', GroupID: 1, Weight: 10 },
  { Type: 'client', UUID: 'bbb', Nickname: 'Backup', GroupID: 1, Weight: 20 },
  { Type: 'monitor', UUID: 'monitor:7', Nickname: 'Mixer', GroupID: 2 },
  { Type: 'dummy', UUID: 'dummy:ddd', Nickname: 'SM Desk', GroupID: null },
  { Type: 'freekiosk', UUID: 'kiosk:kkk', Nickname: 'Lobby', GroupID: null },
];
const Groups = [
  { GroupID: 2, Title: 'Audio', Weight: 20 },
  { GroupID: 1, Title: 'Playback', Weight: 10 },
  { GroupID: 3, Title: 'Empty', Weight: 30 },
];
const Tags = [
  { TagID: 1, Slug: 'video', Scope: { Workspace: false, Groups: [], Clients: ['aaa'], Tags: [] } },
  { TagID: 2, Slug: 'all-av', Scope: { Workspace: false, Groups: [2], Clients: [], Tags: [1] } },
  // A cycle: 3 absorbs 4 absorbs 3.
  {
    TagID: 3,
    Slug: 'loop-a',
    Scope: { Workspace: false, Groups: [], Clients: ['ddd'], Tags: [4] },
  },
  { TagID: 4, Slug: 'loop-b', Scope: { Workspace: false, Groups: [], Clients: [], Tags: [3] } },
];

function Model(extra = {}) {
  return BuildScopeModel({ Entities: EntitiesFromClientViews(Views), Groups, Tags, ...extra });
}

test('dummies and kiosks are scoped bare, monitors keep their prefix', () => {
  assert.equal(ScopedIDForClientView({ UUID: 'dummy:ddd' }), 'ddd');
  assert.equal(ScopedIDForClientView({ UUID: 'kiosk:kkk' }), 'kkk');
  assert.equal(ScopedIDForClientView({ UUID: 'monitor:7' }), 'monitor:7');
  assert.equal(ScopedIDForClientView({ UUID: 'aaa' }), 'aaa');
});

test('the model orders groups by weight and files entities under them', () => {
  const M = Model();
  assert.deepEqual(
    M.Groups.map((G) => G.Label),
    ['Playback', 'Audio', 'Empty']
  );
  assert.deepEqual(M.Groups[0].ChildIDs, ['aaa', 'bbb']);
  assert.deepEqual(M.Groups[1].ChildIDs, ['monitor:7']);
  assert.deepEqual(M.Ungrouped.map((E) => E.ScopedID).sort(), ['ddd', 'kkk']);
  assert.equal(M.AllIDs.length, 5);
});

test('the tag being edited is not offered as its own member', () => {
  const M = Model({ ExcludeTagID: 2 });
  assert.ok(!M.Tags.some((T) => T.TagID === 2));
});

test('checks appear only when asked for, nested under their monitor', () => {
  const Monitors = [{ TargetID: 7, Checks: [{ CheckID: 11, Name: 'Ping', Method: 'ping' }] }];
  assert.ok(!EntitiesFromClientViews(Views, { Monitors }).some((E) => E.Kind === 'check'));
  const WithChecks = EntitiesFromClientViews(Views, {
    Kinds: ['client', 'monitor', 'dummy', 'freekiosk', 'check'],
    Monitors,
  });
  const Check = WithChecks.find((E) => E.Kind === 'check');
  assert.equal(Check.ScopedID, 'check:11');
  assert.equal(Check.ParentScopedID, 'monitor:7');
  assert.equal(Check.GroupID, 2);
  assert.equal(Check.Label, 'Mixer · Ping');
});

test('ticking every member collapses to the group; every entity to Workspace', () => {
  const M = Model();
  let S = ToggleScopeEntity(null, M, 'aaa', true);
  assert.deepEqual(S, { Workspace: false, Groups: [], Clients: ['aaa'], Tags: [] });
  S = ToggleScopeEntity(S, M, 'bbb', true);
  assert.deepEqual(S, { Workspace: false, Groups: [1], Clients: [], Tags: [] });
  for (const ID of ['monitor:7', 'ddd', 'kkk']) S = ToggleScopeEntity(S, M, ID, true);
  assert.deepEqual(S, { Workspace: true, Groups: [], Clients: [], Tags: [] });
});

test('unticking a member of a selected group lists the rest', () => {
  const M = Model();
  const S = ToggleScopeEntity({ Groups: [1] }, M, 'aaa', false);
  assert.deepEqual(S, { Workspace: false, Groups: [], Clients: ['bbb'], Tags: [] });
});

test('unticking a group inside Workspace keeps everything else', () => {
  const M = Model();
  const S = ToggleScopeGroup({ Workspace: true }, M, 1, false);
  assert.equal(S.Workspace, false);
  assert.deepEqual(S.Groups, [2]);
  assert.deepEqual(S.Clients.sort(), ['ddd', 'kkk']);
});

test('an empty group can be ticked and stays named', () => {
  const M = Model();
  const S = ToggleScopeGroup(null, M, 3, true);
  assert.deepEqual(S.Groups, [3]);
  assert.equal(GroupSelectionState(S, M, 3), 'all');
  // And survives an unrelated edit.
  const Next = ToggleScopeEntity(S, M, 'kkk', true);
  assert.deepEqual(Next.Groups, [3]);
  assert.deepEqual(ToggleScopeGroup(Next, M, 3, false).Groups, []);
});

test('tags are tokens: carried through edits, never derived from members', () => {
  const M = Model();
  let S = ToggleScopeTag(null, M.Tags[0].TagID, true);
  assert.deepEqual(S.Tags, [1]);
  // aaa is covered by the tag, but ticking it is a separate, direct choice.
  S = ToggleScopeEntity(S, M, 'bbb', true);
  assert.deepEqual(S, { Workspace: false, Groups: [], Clients: ['bbb'], Tags: [1] });
  assert.deepEqual(ToggleScopeTag(S, 1, false).Tags, []);
});

test('the round trip of a stored scope is stable', () => {
  const M = Model();
  const Stored = { Workspace: false, Groups: [2], Clients: ['ddd', 'aaa'], Tags: [1] };
  const Again = CollapseSelection(ResolveDirectSelection(Stored, M), M, {
    Tags: Stored.Tags,
    Groups: Stored.Groups,
  });
  assert.ok(ScopesEqual(Stored, Again));
});

test('unknown entries survive edits until removed deliberately', () => {
  const M = Model();
  const Stored = { Clients: ['gone', 'check:99', 'aaa'], Groups: [42] };
  assert.deepEqual(UnknownScopeParts(Stored, M), { Clients: ['gone', 'check:99'], Groups: [42] });
  const S = ToggleScopeEntity(Stored, M, 'kkk', true);
  assert.ok(S.Clients.includes('gone') && S.Clients.includes('check:99'));
  assert.ok(S.Groups.includes(42));
  assert.ok(!ToggleScopeEntity(S, M, 'gone', false).Clients.includes('gone'));
});

test('workspace is absolute both ways', () => {
  assert.deepEqual(ToggleScopeWorkspace(true), {
    Workspace: true,
    Groups: [],
    Clients: [],
    Tags: [],
  });
  assert.ok(IsScopeEmpty(ToggleScopeWorkspace(false)));
});

test('tri-states', () => {
  const M = Model();
  assert.equal(GroupSelectionState({ Clients: ['aaa'] }, M, 1), 'some');
  assert.equal(GroupSelectionState({ Clients: ['aaa', 'bbb'] }, M, 1), 'all');
  assert.equal(GroupSelectionState({}, M, 1), 'none');
  assert.equal(WorkspaceSelectionState({ Clients: ['aaa'] }, M), 'some');
  assert.equal(WorkspaceSelectionState({ Workspace: true }, M), 'all');
});

test('membership: direct, group, workspace, nested tag, and cycles terminate', () => {
  assert.equal(ScopeMembershipKindFor({ Clients: ['aaa'] }, { ScopedID: 'aaa' }), 'direct');
  assert.equal(ScopeMembershipKindFor({ Groups: [1] }, { ScopedID: 'aaa', GroupID: 1 }), 'group');
  assert.equal(ScopeMembershipKindFor({ Workspace: true }, { ScopedID: 'x' }), 'workspace');
  // all-av absorbs video, which names aaa.
  assert.equal(ScopeMembershipKindFor({ Tags: [2] }, { ScopedID: 'aaa' }, Tags), 'tag');
  assert.ok(ScopeCoversEntity({ Tags: [4] }, { ScopedID: 'ddd' }, Tags));
  assert.ok(!ScopeCoversEntity({ Tags: [4] }, { ScopedID: 'nope' }, Tags));
  // Without the tag list, tags contribute nothing.
  assert.ok(!ScopeCoversEntity({ Tags: [1] }, { ScopedID: 'aaa' }));
  // A deleted tag never widens a scope.
  assert.ok(!ScopeCoversEntity({ Tags: [99] }, { ScopedID: 'aaa' }, Tags));
  assert.equal(ScopeMembershipKindFor(null, { ScopedID: 'aaa' }), null);
});

test('tag coverage names the tag responsible', () => {
  const M = Model();
  const Coverage = ResolveTagCoverage({ Tags: [2] }, M, Tags);
  assert.deepEqual(Coverage.get('aaa'), ['all-av']);
  assert.deepEqual(Coverage.get('monitor:7'), ['all-av']);
  assert.ok(!Coverage.has('bbb'));
  const All = ResolveCoveredIDs({ Tags: [2], Clients: ['kkk'] }, M, Tags);
  assert.deepEqual([...All].sort(), ['aaa', 'kkk', 'monitor:7']);
});

test('single-entity edits touch only Clients', () => {
  const S = SetScopeClient({ Groups: [1], Tags: [3], Clients: ['x'] }, 'ddd', true);
  assert.deepEqual(S, { Workspace: false, Groups: [1], Clients: ['x', 'ddd'], Tags: [3] });
  assert.deepEqual(SetScopeClient(S, 'x', false).Clients, ['ddd']);
});

test('normalising and summaries', () => {
  assert.deepEqual(
    NormalizeScope({ Groups: ['2', 2, -1], Clients: [' a ', 'a', ''], Tags: [0, 3] }),
    {
      Workspace: false,
      Groups: [2],
      Clients: ['a'],
      Tags: [3],
    }
  );
  const M = Model();
  assert.equal(SummarizeScope({ Workspace: true }, M), 'All clients');
  assert.equal(SummarizeScope({}, M, 'Pick'), 'Pick');
  assert.equal(SummarizeScope({ Groups: [1], Clients: ['ddd'] }, M), 'Playback +1');
  assert.equal(SummarizeScope({ Clients: ['ddd'] }, M), 'SM Desk');
});
