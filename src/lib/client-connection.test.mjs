// A client that is there but not let in. The words are the desk's, so these
// pin the desk's strings: "Refused" on the desk and "Offline" on the phone, for
// the same machine at the same moment, sends the operator looking for a fault
// that is not there.

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BlockedReason,
  BlockedRemedy,
  BlockedStatusWord,
  ConnectionText,
  EncryptionBlockOf,
  KnowsConnection,
} from '../../dist-test/client-connection.js';
import { ClientStatusText } from '../../dist-test/entity-format.js';

const refused = (Block) => ({ Online: false, EncryptionBlock: Block });

test('the server turning a client away is Refused; a client turning the server away is Refusing', () => {
  assert.equal(BlockedStatusWord(refused('required')), 'Refused');
  assert.equal(BlockedStatusWord(refused('key')), 'Refused');
  assert.equal(BlockedStatusWord(refused('certificate')), 'Refusing');
});

test('a client that is simply off, or on, is neither', () => {
  assert.equal(BlockedStatusWord({ Online: false }), null);
  assert.equal(BlockedStatusWord({ Online: false, EncryptionBlock: null }), null);
  assert.equal(BlockedStatusWord({ Online: true, Encrypted: true }), null);
  // Let in on another connection since: online is what it is.
  assert.equal(BlockedStatusWord({ Online: true, EncryptionBlock: 'key' }), null);
  assert.equal(BlockedStatusWord(null), null);
  assert.equal(BlockedStatusWord(undefined), null);
});

test('a reason this app does not know is not guessed at', () => {
  // A newer server may name one: Offline, as before, is better than a wrong word.
  for (const Block of ['quarantined', '', 7, {}, true]) {
    assert.equal(EncryptionBlockOf(refused(Block)), null);
    assert.equal(BlockedStatusWord(refused(Block)), null);
    assert.equal(BlockedReason(refused(Block)), null);
    assert.equal(BlockedRemedy(refused(Block)), null);
  }
});

test('the status line says it where Offline would be, and nowhere else', () => {
  const Base = { Type: 'client', UUID: 'c1', Slug: 'c1' };
  assert.equal(ClientStatusText({ ...Base, Online: false }), 'Offline');
  assert.equal(
    ClientStatusText({ ...Base, ...refused('required') }, BlockedStatusWord(refused('required'))),
    'Refused'
  );
  assert.equal(ClientStatusText({ ...Base, ...refused('key') }, 'Refused'), 'Refused');
  assert.equal(ClientStatusText({ ...Base, ...refused('certificate') }, 'Refusing'), 'Refusing');
  assert.equal(ClientStatusText({ ...Base, Online: true, EncryptionBlock: 'key' }, null), 'Online');
  assert.equal(
    ClientStatusText({ ...Base, ...refused('key'), Identifying: true }, 'Refused'),
    'Identifying'
  );
});

test('the reason under the name is short, and the one the desk gives', () => {
  assert.equal(
    BlockedReason(refused('required')),
    'Encryption is required and this client is not using it'
  );
  assert.equal(BlockedReason(refused('key')), 'Its encryption key does not match');
  assert.equal(BlockedReason(refused('certificate')), "It trusts a different server's certificate");
  assert.equal(BlockedReason({ Online: false }), null);
});

test("the Connection row reads as the desk's Connection field does", () => {
  assert.equal(ConnectionText({ Online: true, Encrypted: true }), 'Encrypted');
  assert.equal(ConnectionText({ Online: true, Encrypted: false }), 'Not encrypted');
  assert.equal(ConnectionText({ Online: true }), 'Connected');
  assert.equal(ConnectionText({ Online: false }), 'Not connected');
  assert.equal(ConnectionText(null), 'Not connected');
  assert.equal(ConnectionText(refused('key')), 'Refused - its encryption key does not match');
  assert.equal(
    ConnectionText(refused('required')),
    'Refused - encryption is required and this client is not using it'
  );
  assert.equal(
    ConnectionText(refused('certificate')),
    "Refusing this server - it trusts a different server's certificate"
  );
});

test('a server that says nothing about the connection gets no Connection row', () => {
  assert.equal(KnowsConnection({ Online: true }), false);
  assert.equal(KnowsConnection({ Online: false, Encrypted: null }), false);
  assert.equal(KnowsConnection(null), false);
  assert.equal(KnowsConnection({ Online: true, Encrypted: false }), true);
  assert.equal(KnowsConnection(refused('certificate')), true);
});

test('each refusal says what puts it right, and where', () => {
  assert.match(BlockedRemedy(refused('required')), /Update ShowTrak Client/);
  assert.match(BlockedRemedy(refused('required')), /Preferred/);
  assert.match(
    BlockedRemedy(refused('key')),
    /reset its encryption key from its Info tab on the server/
  );
  assert.match(BlockedRemedy(refused('certificate')), /import the old server's identity/);
  assert.match(BlockedRemedy(refused('certificate')), /adopt it again/);
  assert.equal(BlockedRemedy({ Online: false }), null);
  assert.equal(BlockedRemedy({ Online: true, EncryptionBlock: 'key' }), null);
});
