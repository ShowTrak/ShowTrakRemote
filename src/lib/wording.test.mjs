// The wording an operator reads when something has gone wrong.
//
// Tested because these are the strings that decide whether a stuck operator
// walks to the desk, waits, retypes a PIN, or gives up on the app - and because
// they are pure functions, so there is no excuse not to.
//
// The repo runs no jsdom (same call as the server and desktop client), so the
// pure logic is extracted deliberately in order to be testable at all.

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ConnectionErrorMessage,
  DescribeServer,
  PairFailureMessage,
  RelativeTime,
} from '../../dist-test/wording.js';

test('no failure means no message at all', () => {
  // An empty string would render an empty red card; null renders nothing.
  assert.equal(PairFailureMessage(null), null);
});

test('every pairing failure names something the operator can act on', () => {
  const Codes = [
    'invalid_pin',
    'code_expired',
    'rate_limited',
    'pairing_disabled',
    'sdk_disabled',
    'token_revoked',
    'unreachable',
  ];
  for (const Code of Codes) {
    const Message = PairFailureMessage(Code);
    assert.ok(Message, `${Code} produced no message`);
    // Not a bare restatement of the failure: each one has to point somewhere.
    assert.ok(Message.length > 30, `${Code} is too terse to be actionable: ${Message}`);
  }
});

test('the messages are distinct, because the remedies are', () => {
  // Two codes sharing a message means one of them is sending the operator to the
  // wrong place.
  const Codes = ['invalid_pin', 'pairing_disabled', 'sdk_disabled', 'token_revoked', 'unreachable'];
  const Messages = new Set(Codes.map((Code) => PairFailureMessage(Code)));
  assert.equal(Messages.size, Codes.length);
});

test('an unknown code admits it rather than guessing a remedy', () => {
  // A newer server can refuse for a reason this build has never heard of.
  const Message = PairFailureMessage('something_from_the_future');
  assert.match(Message, /without saying why/);
});

test('a lockout is reported as a countdown, whatever the code says', () => {
  // Waiting is the only remedy, so the seconds outrank everything else.
  assert.equal(PairFailureMessage('invalid_pin', 42000), 'Too many attempts. Try again in 42s.');
  // Rounded up: "try again in 0s" would be a lie.
  assert.equal(PairFailureMessage(null, 1), 'Too many attempts. Try again in 1s.');
});

test('relative time stays coarse enough to be useful', () => {
  const Now = 1_700_000_000_000;
  assert.equal(RelativeTime(Now - 10_000, Now), 'just now');
  assert.equal(RelativeTime(Now - 5 * 60_000, Now), '5m ago');
  assert.equal(RelativeTime(Now - 3 * 3_600_000, Now), '3h ago');
  assert.equal(RelativeTime(Now - 2 * 86_400_000, Now), '2d ago');
});

test('a missing or impossible timestamp reads as never, not as a negative age', () => {
  const Now = 1_700_000_000_000;
  assert.equal(RelativeTime(0, Now), 'never');
  // Clock skew between phone and server is routine; "in -3m" would be nonsense.
  assert.equal(RelativeTime(Now + 60_000, Now), 'never');
});

test('a server description leads with the address and states the PIN up front', () => {
  assert.equal(
    DescribeServer({ host: '192.168.1.50', port: 3000, version: '3.18.0', pinRequired: true }),
    '192.168.1.50:3000 · v3.18.0 · PIN required'
  );
  assert.equal(
    DescribeServer({ host: '10.0.0.9', port: 3000, pinRequired: false }),
    '10.0.0.9:3000 · No PIN'
  );
});

test('a transport error reads as an unreachable server, not as socket jargon', () => {
  for (const Raw of ['websocket error', 'xhr poll error', 'timeout', '', null]) {
    assert.equal(ConnectionErrorMessage(Raw), "Can't reach the server - showing last known state");
  }
  // A reason the server gave points somewhere, so it is kept.
  assert.equal(ConnectionErrorMessage('Unauthorized'), 'Unauthorized - showing last known state');
});
