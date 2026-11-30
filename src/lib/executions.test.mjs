// What the execution panel shows, and when it stops showing it.
//
// The cases below are the ones where being wrong is quiet rather than loud: a
// panel that hides while work is still running, a failure rolled up as a
// success, or housekeeping presented as something the operator asked for.

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AllSettled,
  DEPLOYMENT_SCRIPT_NAME,
  DescribeExecution,
  ExecutionClientLabel,
  FormatMs,
  IsQueued,
  IsSettled,
  RetryableRequestIds,
  ShouldAutoDismiss,
  SummariseExecutions,
  VisibleExecutions,
} from '../../dist-test/executions.js';

function Execution(overrides = {}) {
  return {
    Internal: false,
    RequestID: 'req-1',
    Status: 'Pending',
    Progress: 0,
    StatusText: 'Running',
    Timer: { Start: 1_800_000_000_000, End: null, Duration: null },
    Client: { UUID: 'uuid-a', Nickname: 'FOH Playback', Hostname: 'FOH-PC-01' },
    Script: { ID: 'reboot', Name: 'Reboot' },
    Error: null,
    ...overrides,
  };
}

// --- What is shown -----------------------------------------------------------

test('deployment executions are suppressed', () => {
  // The server runs these for itself whenever a client connects. A progress bar
  // for housekeeping nobody asked for teaches people to ignore the panel.
  const Visible = VisibleExecutions([
    Execution({ Script: { ID: 'deploy', Name: DEPLOYMENT_SCRIPT_NAME } }),
    Execution({ RequestID: 'real' }),
  ]);
  assert.deepEqual(
    Visible.map((Entry) => Entry.RequestID),
    ['real']
  );
});

test('other internal executions are NOT suppressed', () => {
  // `Internal` also covers integrated actions, which an operator did ask for.
  // Filtering on the flag rather than the deployment name would hide those too.
  const Visible = VisibleExecutions([Execution({ Internal: true })]);
  assert.equal(Visible.length, 1);
});

test('narrowing to a client matches on UUID, not on name', () => {
  // A client can be renamed or re-slugged mid-run; its UUID cannot change.
  const Visible = VisibleExecutions(
    [
      Execution({ RequestID: 'mine' }),
      Execution({
        RequestID: 'theirs',
        Client: { UUID: 'uuid-b', Nickname: 'FOH Playback', Hostname: 'FOH-PC-01' },
      }),
    ],
    { clientUuid: 'uuid-a' }
  );
  assert.deepEqual(
    Visible.map((Entry) => Entry.RequestID),
    ['mine']
  );
});

test('server order is preserved', () => {
  const Order = ['a', 'b', 'c'];
  const Visible = VisibleExecutions(Order.map((Id) => Execution({ RequestID: Id })));
  assert.deepEqual(
    Visible.map((Entry) => Entry.RequestID),
    Order
  );
});

// --- When it goes away -------------------------------------------------------

test('queued and running both count as unsettled', () => {
  // The server has no separate running state, so this is the only reliable "is
  // it over" test. Getting it wrong would hide a panel over a queue that has
  // not started.
  assert.equal(IsSettled(Execution({ StatusText: 'Queued' })), false);
  assert.equal(IsSettled(Execution({ StatusText: 'Running' })), false);
  assert.equal(IsSettled(Execution({ Status: 'Completed' })), true);
  assert.equal(IsSettled(Execution({ Status: 'Failed' })), true);
});

test('queued is distinguished only by its status text', () => {
  assert.equal(IsQueued(Execution({ StatusText: 'Queued' })), true);
  assert.equal(IsQueued(Execution({ StatusText: 'Running' })), false);
  // A settled execution is not queued whatever its last text said.
  assert.equal(IsQueued(Execution({ Status: 'Completed', StatusText: 'Queued' })), false);
});

test('a batch is only settled when every one of them is', () => {
  // Four done and the fifth still going is not finished, and hiding it would
  // take away the one thing the operator is waiting on.
  assert.equal(
    AllSettled([Execution({ Status: 'Completed' }), Execution({ RequestID: 'b' })]),
    false
  );
  assert.equal(
    AllSettled([
      Execution({ Status: 'Completed' }),
      Execution({ RequestID: 'b', Status: 'Failed' }),
    ]),
    true
  );
});

test('an empty batch is not "settled" - there is nothing to dismiss', () => {
  assert.equal(AllSettled([]), false);
});

// --- How it reads ------------------------------------------------------------

test('failures are named even when most of the batch succeeded', () => {
  // "18 of 20 done" reads as success. The two that did not are the only part
  // anybody has to act on.
  const Summary = SummariseExecutions([
    ...Array.from({ length: 18 }, (_, I) =>
      Execution({ RequestID: `ok-${I}`, Status: 'Completed' })
    ),
    Execution({ RequestID: 'bad-1', Status: 'Failed' }),
    Execution({ RequestID: 'bad-2', Status: 'Failed' }),
  ]);
  assert.equal(Summary.failed, 2);
  assert.match(Summary.label, /^2 failed/);
});

test('a mixed live batch leads with what is still running', () => {
  const Summary = SummariseExecutions([
    Execution({ RequestID: 'live' }),
    Execution({ RequestID: 'bad', Status: 'Failed' }),
  ]);
  assert.equal(Summary.running, 1);
  assert.equal(Summary.label, '1 running · 1 failed');
});

test('a clean finish says so plainly', () => {
  const Summary = SummariseExecutions([
    Execution({ Status: 'Completed' }),
    Execution({ RequestID: 'b', Status: 'Completed' }),
  ]);
  assert.equal(Summary.label, '2 done');
});

test('a failed execution shows its error, not the word Failed', () => {
  // The error is the thing that says what to go and do.
  assert.equal(
    DescribeExecution(Execution({ Status: 'Failed', Error: 'Exit code 1' })),
    'Exit code 1'
  );
  // …falling back to the word when the server gave no reason.
  assert.equal(DescribeExecution(Execution({ Status: 'Failed', Error: null })), 'Failed');
});

test('a completed execution reports how long it took', () => {
  assert.equal(
    DescribeExecution(
      Execution({ Status: 'Completed', Timer: { Start: 0, End: 2400, Duration: 2400 } })
    ),
    'Done in 2.4s'
  );
  assert.equal(DescribeExecution(Execution({ Status: 'Completed' })), 'Done');
});

test('durations read in the units a person would say', () => {
  assert.equal(FormatMs(240), '240ms');
  assert.equal(FormatMs(2400), '2.4s');
  assert.equal(FormatMs(42_000), '42s');
  assert.equal(FormatMs(95_000), '1m 35s');
});

test('a client with no name falls back rather than reading as blank', () => {
  assert.equal(ExecutionClientLabel(Execution()), 'FOH Playback');
  assert.equal(
    ExecutionClientLabel(Execution({ Client: { UUID: 'u', Nickname: null, Hostname: 'HOST-1' } })),
    'HOST-1'
  );
  assert.equal(
    ExecutionClientLabel(Execution({ Client: { UUID: 'u', Nickname: null, Hostname: null } })),
    'u'
  );
});

// --- Failures and Retry --------------------------------------------------------

test('a clean finish closes itself; a failure waits for the operator', () => {
  const Done = Execution({ Status: 'Completed' });
  const Failed = Execution({ RequestID: 'req-2', Status: 'Failed', Error: 'Exit code 1' });
  assert.equal(ShouldAutoDismiss([Done]), true);
  // A failure that vanishes after five seconds is one nobody saw.
  assert.equal(ShouldAutoDismiss([Done, Failed]), false);
  // Still running: nothing to dismiss yet.
  assert.equal(ShouldAutoDismiss([Done, Execution({ RequestID: 'req-3' })]), false);
  assert.equal(ShouldAutoDismiss([]), false);
});

test('only failures the server would retry are offered, in panel order', () => {
  const List = [
    Execution({ RequestID: 'a', Status: 'Failed' }),
    Execution({ RequestID: 'b', Status: 'Completed' }),
    // Housekeeping does not record what it sent, so the server cannot retry it.
    Execution({
      RequestID: 'c',
      Status: 'Failed',
      Internal: true,
      Script: { ID: 'wol', Name: 'Wake on LAN' },
    }),
    // An integrated event is internal, but it is the operator's own action.
    Execution({
      RequestID: 'd',
      Status: 'Failed',
      Internal: true,
      Script: { ID: 'evt', Name: 'Integrated Event: Power On' },
    }),
    Execution({ RequestID: 'e', Status: 'Failed', Client: null }),
  ];
  assert.deepEqual(RetryableRequestIds(List), ['a', 'd']);
});
