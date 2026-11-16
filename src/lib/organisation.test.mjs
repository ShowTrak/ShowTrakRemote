// The group and tag managers' rules.
//
// Pinned because a wrong answer here is either a refusal the operator did not
// expect (a title the phone allowed and the server rejects) or a silent wrong
// call (a monitor moved with UpdateClient, which the server rejects as an
// unknown UUID).

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  GroupTitleProblem,
  GroupWidthCall,
  GroupWidthOf,
  KeyBindHolder,
  KeyBindLabel,
  KEY_BINDS,
  MoveInOrder,
  MoveToGroupCall,
  SlugProblem,
  TagDisplayOf,
} from '../../dist-test/organisation.js';

const Groups = [
  { GroupID: 1, Title: 'FOH', KeyBind: 'Digit1' },
  { GroupID: 2, Title: 'Backstage', KeyBind: null },
];

test('group titles: length and case-insensitive duplicates', () => {
  assert.equal(GroupTitleProblem('ab', Groups), 'At least 3 characters.');
  assert.equal(GroupTitleProblem('x'.repeat(33), Groups), 'At most 32 characters.');
  assert.equal(GroupTitleProblem(' foh ', Groups), 'A group with this name already exists.');
  // Renaming a group to its own name (in another case) is fine.
  assert.equal(GroupTitleProblem('Foh', Groups, 1), null);
  assert.equal(GroupTitleProblem('Lighting', Groups), null);
});

test('slugs', () => {
  assert.equal(SlugProblem(''), 'Required.');
  assert.equal(SlugProblem('has space'), 'Only letters, numbers, - and _.');
  assert.equal(SlugProblem('foh_main-1'), null);
});

test('widths: full wins, spans clamp', () => {
  assert.equal(GroupWidthOf({ GroupID: 1, isFullWidth: true, ColumnSpan: 3 }), 'full');
  assert.equal(GroupWidthOf({ GroupID: 1, isFullWidth: false, ColumnSpan: 3 }), '3');
  assert.equal(GroupWidthOf({ GroupID: 1, isFullWidth: false }), '1');
  assert.equal(GroupWidthOf({ GroupID: 1, ColumnSpan: 9 }), '6');
  assert.deepEqual(GroupWidthCall(4, 'full'), ['Groups:SetFullWidth', [4, true]]);
  assert.deepEqual(GroupWidthCall(4, '2'), ['Groups:SetColumnSpan', [4, 2]]);
});

test('key binds', () => {
  assert.equal(KEY_BINDS.length, 20);
  assert.equal(KeyBindLabel('Digit3'), 'KB 3');
  assert.equal(KeyBindLabel('Numpad0'), 'NP 0');
  assert.equal(KeyBindLabel(null), null);
  assert.equal(KeyBindHolder('Digit1', Groups, 2)?.GroupID, 1);
  assert.equal(KeyBindHolder('Digit1', Groups, 1), undefined);
});

test('moving in an order', () => {
  assert.deepEqual(MoveInOrder([1, 2, 3], 2, -1), [2, 1, 3]);
  assert.deepEqual(MoveInOrder([1, 2, 3], 2, 1), [1, 3, 2]);
  assert.deepEqual(MoveInOrder([1, 2, 3], 1, -1), [1, 2, 3]);
  assert.deepEqual(MoveInOrder([1, 2, 3], 9, 1), [1, 2, 3]);
});

test('tag display defaults to name', () => {
  assert.equal(TagDisplayOf(undefined), 'name');
  assert.equal(TagDisplayOf('BOTH'), 'both');
  assert.equal(TagDisplayOf('weird'), 'name');
});

test('each kind moves through its own handler, with only GroupID', () => {
  assert.deepEqual(MoveToGroupCall({ UUID: 'abc' }, 2), ['UpdateClient', ['abc', { GroupID: 2 }]]);
  assert.deepEqual(MoveToGroupCall({ UUID: 'monitor:7' }, null), [
    'UpdateMonitoringTarget',
    [7, { GroupID: null }],
  ]);
  assert.deepEqual(MoveToGroupCall({ UUID: 'dummy:ddd' }, 1), [
    'UpdateDummyClient',
    ['ddd', { GroupID: 1 }],
  ]);
  assert.deepEqual(MoveToGroupCall({ UUID: 'kiosk:kkk' }, 1), [
    'UpdateFreeKioskTerminal',
    ['kkk', { GroupID: 1 }],
  ]);
});
