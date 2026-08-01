// Grouping the workspace the way the operator organised it.
//
// The happy path is obvious; the three cases worth pinning are the ones that
// silently lose an entity, because a machine that exists but appears on no
// screen is the single failure this view must not have.

import test from 'node:test';
import assert from 'node:assert/strict';

import { BuildSections } from '../../dist-test/sections.js';

const GROUPS = [
  { GroupID: 1, Title: 'Front of House', Slug: 'foh', Weight: 0 },
  { GroupID: 2, Title: 'Stage', Slug: 'stage', Weight: 1 },
  { GroupID: 3, Title: 'Control', Slug: 'control', Weight: 2 },
];

function client(slug, groupId) {
  return { Type: 'client', UUID: `uuid-${slug}`, Slug: slug, GroupID: groupId, Online: true };
}

test('clients are grouped under their group', () => {
  const Sections = BuildSections([client('a', 1), client('b', 2), client('c', 1)], GROUPS);

  assert.deepEqual(
    Sections.map((Section) => Section.title),
    ['Front of House', 'Stage']
  );
  assert.deepEqual(
    Sections[0].members.map((Member) => Member.Slug),
    ['a', 'c']
  );
});

test('groups keep their configured order, not alphabetical', () => {
  // The order is a decision the operator made — often to match the physical
  // room. Re-sorting it alphabetically would scramble the rig.
  const Sections = BuildSections([client('a', 3), client('b', 1), client('c', 2)], GROUPS);

  assert.deepEqual(
    Sections.map((Section) => Section.title),
    ['Front of House', 'Stage', 'Control']
  );
});

test('an empty group is dropped rather than shown as a heading with nothing under it', () => {
  const Sections = BuildSections([client('a', 1)], GROUPS);
  assert.equal(Sections.length, 1);
  assert.equal(Sections[0].slug, 'foh');
});

test('an ungrouped client lands in a trailing catch-all, never nowhere', () => {
  const Sections = BuildSections([client('a', 1), client('loose', null)], GROUPS);

  const Last = Sections.at(-1);
  assert.equal(Last.title, 'Ungrouped');
  assert.equal(Last.slug, null, 'the catch-all has no group slug to roll up');
  assert.deepEqual(
    Last.members.map((Member) => Member.Slug),
    ['loose']
  );
});

test('a client whose group the server never sent is still shown', () => {
  // Happens when a group is deleted at the desk while the phone is connected,
  // and when the group list and client list arrive out of order. Either way the
  // client must not vanish.
  const Sections = BuildSections([client('orphan', 99)], GROUPS);

  assert.equal(Sections.length, 1);
  assert.equal(Sections[0].title, 'Ungrouped');
  assert.equal(Sections[0].members[0].Slug, 'orphan');
});

test('every entity appears exactly once, whatever the shape of the input', () => {
  const Clients = [
    client('a', 1),
    client('b', 2),
    client('c', null),
    client('d', 99),
    client('e', 1),
  ];
  const Sections = BuildSections(Clients, GROUPS);

  const Seen = Sections.flatMap((Section) => Section.members.map((Member) => Member.Slug));
  assert.equal(Seen.length, Clients.length, 'an entity was dropped or duplicated');
  assert.deepEqual([...Seen].sort(), ['a', 'b', 'c', 'd', 'e']);
});

test('no groups at all still renders every client', () => {
  const Sections = BuildSections([client('a', 1), client('b', null)], []);
  assert.equal(Sections.length, 1);
  assert.equal(Sections[0].members.length, 2);
});

test('an empty workspace produces no sections', () => {
  assert.deepEqual(BuildSections([], GROUPS), []);
});
