// Timeline bucketing.
//
// The claims worth pinning down are the ones that would fail SILENTLY: a strip
// that quietly drops a sample, or fills a gap with the colour beside it, still
// renders — it just renders a lie. Every case below is one of those.

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BuildStatusBlocks,
  HISTORY_BLOCK_COUNT,
  HISTORY_WINDOW_MS,
  LiveState,
} from '../../dist-test/timeline.js';

const NOW = 1_800_000_000_000;
const MINUTE = HISTORY_WINDOW_MS / HISTORY_BLOCK_COUNT;

/** A sample `minutesAgo` before NOW. */
function At(minutesAgo, state) {
  return {
    ts: NOW - minutesAgo * MINUTE,
    online: state !== 'OFFLINE',
    degraded: state === 'DEGRADED',
  };
}

test('always returns a full window, however few samples there are', () => {
  assert.equal(BuildStatusBlocks([], NOW).length, HISTORY_BLOCK_COUNT);
  assert.equal(BuildStatusBlocks([At(5, 'ONLINE')], NOW).length, HISTORY_BLOCK_COUNT);
});

test('a block with no samples stays IDLE rather than inheriting its neighbour', () => {
  // The whole point of a fixed window: a sampling gap has to READ as a gap.
  // Carrying the previous colour forward would draw an hour of green over a
  // client that was not reporting at all.
  const Blocks = BuildStatusBlocks([At(59, 'ONLINE'), At(1, 'ONLINE')], NOW);
  assert.equal(Blocks[1].state, 'ONLINE');
  assert.equal(Blocks[59].state, 'ONLINE');
  assert.ok(Blocks.slice(2, 59).every((Block) => Block.state === 'IDLE' && Block.count === 0));
});

test('a block takes the worst state seen inside it', () => {
  // One outage inside a minute is an outage, not an average. This is the rule
  // the desktop uses, and disagreeing with it would mean the two screens paint
  // the same minute different colours.
  const Ts = NOW - 30 * MINUTE;
  const Blocks = BuildStatusBlocks(
    [
      { ts: Ts, online: true, degraded: false },
      { ts: Ts + 1000, online: false, degraded: false },
      { ts: Ts + 2000, online: true, degraded: false },
    ],
    NOW
  );
  const Block = Blocks.find((Candidate) => Candidate.count > 0);
  assert.equal(Block.state, 'OFFLINE');
  assert.equal(Block.count, 3);
});

test('degraded outranks online but not offline', () => {
  const Ts = NOW - 10 * MINUTE;
  const Degraded = BuildStatusBlocks(
    [
      { ts: Ts, online: true, degraded: false },
      { ts: Ts + 1, online: true, degraded: true },
    ],
    NOW
  ).find((Block) => Block.count > 0);
  assert.equal(Degraded.state, 'DEGRADED');

  const Offline = BuildStatusBlocks(
    [
      { ts: Ts, online: false, degraded: false },
      { ts: Ts + 1, online: true, degraded: true },
    ],
    NOW
  ).find((Block) => Block.count > 0);
  assert.equal(Offline.state, 'OFFLINE');
});

test('samples outside the window are dropped, not clamped to an edge', () => {
  // Clamping would pile a whole day of history onto block zero and paint it the
  // worst thing that ever happened to the machine.
  const Blocks = BuildStatusBlocks(
    [
      { ts: NOW - HISTORY_WINDOW_MS - 60_000, online: false, degraded: false },
      { ts: NOW + 60_000, online: false, degraded: false },
    ],
    NOW
  );
  assert.ok(Blocks.every((Block) => Block.count === 0 && Block.state === 'IDLE'));
});

test('malformed samples are ignored rather than throwing', () => {
  const Blocks = BuildStatusBlocks([{ ts: null }, { ts: 'nonsense' }, {}, At(2, 'ONLINE')], NOW);
  assert.equal(Blocks.filter((Block) => Block.count > 0).length, 1);
});

test('blocks run oldest first and tile the window exactly', () => {
  const Blocks = BuildStatusBlocks([], NOW);
  assert.equal(Blocks[0].start, NOW - HISTORY_WINDOW_MS);
  assert.equal(Blocks[HISTORY_BLOCK_COUNT - 1].end, NOW);
  for (let Index = 1; Index < Blocks.length; Index += 1) {
    assert.equal(Blocks[Index].start, Blocks[Index - 1].end);
  }
});

test('LiveState reads the record, not the history', () => {
  assert.equal(LiveState({ Online: true }), 'ONLINE');
  assert.equal(LiveState({ Online: true, Degraded: true }), 'DEGRADED');
  assert.equal(LiveState({ Online: false, Degraded: true }), 'OFFLINE');
  assert.equal(LiveState({}), 'OFFLINE');
});
