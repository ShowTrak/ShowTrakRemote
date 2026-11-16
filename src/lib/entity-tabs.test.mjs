// The tab matrix must match what the desk shows on a remote surface, kind by
// kind and in order, so the same thing is in the same place on both.

import assert from 'node:assert/strict';
import test from 'node:test';

import { EntityKindOf, ResolveTab, TabsFor } from '../../dist-test/entity-tabs.js';

const Keys = (kind) => TabsFor(kind).map((Tab) => Tab.key);

test('a client has every inventory tab, and no desktop-only Actions', () => {
  assert.deepEqual(Keys('client'), [
    'status',
    'info',
    'variables',
    'wol',
    'usb',
    'storage',
    'video',
    'audio',
    'network',
    'apps',
    'usage',
    'power',
    'logs',
  ]);
});

test('the other kinds match the desk', () => {
  assert.deepEqual(Keys('integrated'), ['status', 'info', 'wol', 'logs']);
  assert.deepEqual(Keys('target'), ['status', 'actions', 'checks', 'settings', 'logs']);
  assert.deepEqual(Keys('dummy'), ['status', 'settings', 'logs']);
  assert.deepEqual(Keys('freekiosk'), [
    'status',
    'controls',
    'content',
    'screen',
    'battery',
    'network',
    'misc',
    'settings',
    'logs',
  ]);
});

test('every kind starts on Status and ends on Logs', () => {
  for (const Kind of ['client', 'integrated', 'target', 'dummy', 'freekiosk']) {
    const List = Keys(Kind);
    assert.equal(List[0], 'status');
    assert.equal(List[List.length - 1], 'logs');
  }
});

test('kind follows the entity type, with integrated clients told apart', () => {
  assert.equal(EntityKindOf({ Type: 'client' }), 'client');
  assert.equal(EntityKindOf({ Type: 'client', Integrated: true }), 'integrated');
  assert.equal(EntityKindOf({ Type: 'monitor' }), 'target');
  assert.equal(EntityKindOf({ Type: 'dummy' }), 'dummy');
  assert.equal(EntityKindOf({ Type: 'freekiosk' }), 'freekiosk');
  // An entity type newer than the app reads as a plain client rather than failing.
  assert.equal(EntityKindOf({ Type: 'something-new' }), 'client');
});

test('a tab the kind does not have falls back to Status', () => {
  assert.equal(ResolveTab('client', 'usb'), 'usb');
  assert.equal(ResolveTab('dummy', 'usb'), 'status');
  assert.equal(ResolveTab('target', undefined), 'status');
});
