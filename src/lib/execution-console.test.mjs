// The console sheet's text: what each entry looks like, where lines break, and
// the notes that explain gaps. Being wrong here reads as a script that printed
// something it did not, or a console that silently lost the start of a run.

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AppendConsole,
  ConsoleNotes,
  ConsoleStatusLabel,
  EMPTY_CONSOLE,
  FormatConsoleEntry,
} from '../../dist-test/execution-console.js';

const At = new Date(2026, 10, 19, 9, 5, 7).getTime();

function Entry(overrides = {}) {
  return { Seq: 1, Time: At, Kind: 'stdout', Text: 'hello', ...overrides };
}

function Text(buffer) {
  return buffer.Runs.map((Run) => Run.Text).join('');
}

test('entries read as the desktop console shows them', () => {
  assert.deepEqual(FormatConsoleEntry(Entry({ Kind: 'stage', Text: 'Queued' })), {
    Text: '[09:05:07] Queued',
    Style: 'stage',
    OwnLine: true,
  });
  assert.equal(FormatConsoleEntry(Entry({ Kind: 'stderr', Text: 'oops' })).Style, 'stderr');
  assert.equal(
    FormatConsoleEntry(Entry({ Kind: 'result', Text: 'Exit code 2', Error: true })).Text,
    '[09:05:07] Failed: Exit code 2'
  );
  assert.equal(
    FormatConsoleEntry(Entry({ Kind: 'result', Text: '' })).Text,
    '[09:05:07] Completed'
  );
  // A kind this app has never heard of still shows, as a stage line.
  assert.equal(FormatConsoleEntry(Entry({ Kind: 'future', Text: 'x' })).Style, 'stage');
});

test('script output is joined as printed; stages always start a fresh line', () => {
  let Buffer = AppendConsole(EMPTY_CONSOLE, [
    Entry({ Seq: 1, Kind: 'stage', Text: 'Running' }),
    Entry({ Seq: 2, Text: 'part one, ' }),
    Entry({ Seq: 3, Text: 'part two' }),
  ]);
  Buffer = AppendConsole(Buffer, [Entry({ Seq: 4, Kind: 'result', Text: '' })]);
  assert.equal(Text(Buffer), '[09:05:07] Running\npart one, part two\n[09:05:07] Completed\n');
  // Same-style neighbours share a run rather than a Text node each.
  assert.equal(Buffer.Runs.length, 3);
});

test('the oldest output goes first once over the cap', () => {
  const Buffer = AppendConsole(
    EMPTY_CONSOLE,
    [Entry({ Seq: 1, Text: 'aaaa' }), Entry({ Seq: 2, Kind: 'stderr', Text: 'bbbb' })],
    6
  );
  assert.equal(Text(Buffer), 'aabbbb');
  assert.equal(Buffer.Chars, 6);
  assert.equal(Buffer.Clipped, true);
});

test('notes explain what the console cannot show', () => {
  const Stream = { Trimmed: false, HasStreamOutput: true, ClientTruncated: false };
  assert.deepEqual(ConsoleNotes(Stream, { internal: false, sawTail: false }), []);
  assert.equal(
    ConsoleNotes({ ...Stream, HasStreamOutput: false }, { internal: false, sawTail: true }).length,
    1
  );
  // Server-side work has no console of its own: no "update your client" note.
  assert.deepEqual(
    ConsoleNotes({ ...Stream, HasStreamOutput: false }, { internal: true, sawTail: true }),
    []
  );
  assert.equal(ConsoleNotes(Stream, { internal: false, sawTail: false, clipped: true }).length, 1);
});

test('queued and running both read as Running', () => {
  assert.equal(ConsoleStatusLabel('Pending'), 'Running');
  assert.equal(ConsoleStatusLabel('Failed'), 'Failed');
  assert.equal(ConsoleStatusLabel(null), 'Loading');
});
