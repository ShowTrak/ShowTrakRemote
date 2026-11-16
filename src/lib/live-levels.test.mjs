// The meter rules must match the desk's, so a meter on the phone reads at the
// same width, in the same colour, with the same peak behaviour.

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  FormatFader,
  FormatLevel,
  GroupChannels,
  LevelPercent,
  LevelZoneOf,
  LiveLevelsStatus,
  NextPeak,
} from '../../dist-test/live-levels.js';

test('the scale runs from −60 dB (empty) to 0 dB (full)', () => {
  assert.equal(LevelPercent(null), 0);
  assert.equal(LevelPercent(-90), 0);
  assert.equal(LevelPercent(-60), 0);
  assert.equal(LevelPercent(-30), 50);
  assert.equal(LevelPercent(0), 100);
  assert.equal(LevelPercent(6), 100);
});

test('amber from −12 dB, red from −3 dB', () => {
  assert.equal(LevelZoneOf(-20), 'ok');
  assert.equal(LevelZoneOf(-12), 'hot');
  assert.equal(LevelZoneOf(-3), 'clip');
  assert.equal(LevelZoneOf(null), 'ok');
});

test('readouts', () => {
  assert.equal(FormatLevel(-18.46), '-18.5 dB');
  assert.equal(FormatLevel(null), '−∞');
  assert.equal(FormatFader(3.5), '+3.5');
  assert.equal(FormatFader(null), '−∞');
  assert.equal(FormatFader(undefined), '-');
});

test('a peak holds, then falls to meet the level', () => {
  const First = NextPeak(undefined, -10, 0);
  assert.deepEqual(First, { db: -10, at: 0 });
  // Quieter within the hold: stays.
  assert.deepEqual(NextPeak(First, -30, 1000), First);
  // Louder: takes over at once.
  assert.deepEqual(NextPeak(First, -5, 1000), { db: -5, at: 1000 });
  // After the hold it falls at 20 dB a second: half a second past it is 10 dB lower.
  assert.deepEqual(NextPeak(First, -40, 2000), { db: -20, at: 0 });
  // Once it has fallen to the level it sits there.
  assert.deepEqual(NextPeak(First, -40, 5000), { db: -40, at: 5000 });
});

test('status line and grouping', () => {
  assert.deepEqual(LiveLevelsStatus({ State: 'live' }), { text: 'Live', kind: 'live' });
  assert.equal(LiveLevelsStatus({ State: 'unavailable', Message: 'Busy' }).text, 'Busy');
  assert.deepEqual(
    GroupChannels([
      { Group: 'Inputs', ID: 'a' },
      { Group: 'Inputs', ID: 'b' },
      { Group: 'Outputs', ID: 'c' },
    ]).map((Group) => [Group.name, Group.channels.length]),
    [
      ['Inputs', 2],
      ['Outputs', 1],
    ]
  );
});

test('the fader slider runs −60.5..+10 with its bottom step as −∞', async () => {
  const { FaderToSlider, SliderToFader, StepFader, FractionToSlider, SliderFraction } =
    await import('../../dist-test/live-levels.js');
  assert.equal(FaderToSlider(null), -60.5);
  assert.equal(FaderToSlider(undefined), -60.5);
  assert.equal(FaderToSlider(-80), -60);
  assert.equal(FaderToSlider(20), 10);
  assert.equal(SliderToFader(-60.5), null);
  assert.equal(SliderToFader(-60.3), null);
  assert.equal(SliderToFader(-60.1), -60);
  assert.equal(SliderToFader(-6.26), -6.5);
  assert.equal(SliderToFader(-6.2), -6);
  assert.equal(SliderToFader(12), 10);
  assert.equal(StepFader(null, 1), -60);
  assert.equal(StepFader(-60, -1), null);
  assert.equal(StepFader(0, 1), 0.5);
  assert.equal(StepFader(10, 1), 10);
  assert.equal(FractionToSlider(0), -60.5);
  assert.equal(FractionToSlider(1), 10);
  assert.equal(SliderFraction(-60.5), 0);
  assert.equal(SliderFraction(10), 1);
});

test('a dragged fader sends at most once per interval, and the release always', async () => {
  const { CreateThrottledSender } = await import('../../dist-test/live-levels.js');
  let Now = 0;
  const Timers = new Map();
  let NextId = 1;
  const Clock = {
    now: () => Now,
    setTimeout: (run, ms) => {
      const Id = NextId++;
      Timers.set(Id, { run, at: Now + ms });
      return Id;
    },
    clearTimeout: (Id) => Timers.delete(Id),
  };
  const Advance = (ms) => {
    Now += ms;
    for (const [Id, Timer] of [...Timers]) {
      if (Timer.at <= Now) {
        Timers.delete(Id);
        Timer.run();
      }
    }
  };
  const Sent = [];
  const Sender = CreateThrottledSender((Value, Final) => Sent.push([Value, Final]), 100, Clock);
  Sender.update(-10);
  assert.deepEqual(Sent, [[-10, false]]);
  Advance(20);
  Sender.update(-9);
  Advance(20);
  Sender.update(-8);
  assert.equal(Sent.length, 1, 'held back inside the interval');
  Advance(60);
  assert.deepEqual(Sent[1], [-8, false], 'only the newest waiting value goes');
  Advance(10);
  Sender.update(-7);
  Sender.finish(-6);
  Advance(500);
  assert.deepEqual(Sent.slice(2), [[-6, true]], 'release cancels the waiting value and is final');
});
