// Dummy and FreeKiosk editor payloads, and favourite matching.

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CleanAddress,
  DummyDraftOf,
  DummyPayload,
  IsFavourite,
  KioskDraftOf,
  KioskPayload,
  ValidateDummy,
  ValidateKiosk,
} from '../../dist-test/entity-editors.js';

test('dummy drafts round-trip, with the interval in seconds', () => {
  const Draft = DummyDraftOf({ DummyID: 'Dummy-1', Nickname: 'Desk', Interval: 45000, GroupID: 2 });
  assert.equal(Draft.IntervalSeconds, 45);
  assert.equal(ValidateDummy(Draft), null);
  assert.deepEqual(DummyPayload(Draft), {
    DummyID: 'Dummy-1',
    Nickname: 'Desk',
    Interval: 45000,
    GroupID: 2,
  });
  assert.match(ValidateDummy({ ...Draft, DummyID: 'has space' }), /letters/);
  assert.match(ValidateDummy({ ...Draft, IntervalSeconds: 2 }), /between 5 and 300/);
});

test('kiosk addresses are bare', () => {
  assert.equal(CleanAddress(' http://10.0.0.5/ '), '10.0.0.5');
  assert.match(ValidateKiosk({ ...KioskDraftOf({}), Address: '10.0.0.5/admin' }), /path/);
});

test('kiosk payloads keep the key unless set or cleared, and merge settings', () => {
  const Draft = KioskDraftOf({
    Nickname: 'Lobby',
    Address: '10.0.0.5',
    Port: 8080,
    Interval: 30000,
    TimeoutMs: 5000,
    Slug: 'Lobby',
    Settings: { DisplayMode: 'media_player' },
  });
  assert.equal(Draft.DisplayMode, 'media_player');
  assert.equal(ValidateKiosk(Draft), null);
  const Keep = KioskPayload(
    { ...Draft, DisplayMode: 'webview' },
    { A_x_On: true, DisplayMode: 'media_player' },
    true
  );
  assert.deepEqual(Keep, {
    Nickname: 'Lobby',
    Address: '10.0.0.5',
    Port: 8080,
    Interval: 30000,
    TimeoutMs: 5000,
    GroupID: null,
    Settings: { A_x_On: true, DisplayMode: 'webview' },
    Slug: 'Lobby',
  });
  assert.equal(
    KioskPayload({ ...Draft, ApiKeyChange: 'set', ApiKey: ' k ' }, {}, true).ApiKey,
    'k'
  );
  assert.equal(KioskPayload({ ...Draft, ApiKeyChange: 'clear' }, {}, true).ClearApiKey, true);
  assert.equal('Slug' in KioskPayload(Draft, {}, false), false);
  assert.match(ValidateKiosk({ ...Draft, ApiKeyChange: 'set', ApiKey: '' }), /API key/);
  assert.match(ValidateKiosk({ ...Draft, TimeoutSeconds: 60 }), /timeout/);
});

test('favourites match per declared parameter, as strings', () => {
  const List = [{ Method: 'qlab5', ActionID: 'go', Params: { Cue: 1 } }];
  assert.equal(IsFavourite(List, 'qlab5', 'go', ['Cue'], { Cue: '1' }), true);
  assert.equal(IsFavourite(List, 'qlab5', 'go', ['Cue'], { Cue: '2' }), false);
  assert.equal(IsFavourite(List, 'qlab5', 'stop', [], {}), false);
});
