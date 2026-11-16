// Live audio meters: the scale, colour zones and peak hold.
//
// The phone's copy of the desk's rules (ShowTrakServer's
// src/UI/js/app/lib/live-levels.ts), so a meter sits at the same width, turns
// amber and red at the same levels, and holds its peak the same way on both.

import type { MonitorLiveLevelsCheck } from '@showtrak/server-sdk';

/** The bottom of the meter scale; anything quieter reads as an empty bar. */
export const METER_FLOOR_DB = -60;
/** From here up the bar turns amber, and from CLIP_DB red. */
export const HOT_DB = -12;
export const CLIP_DB = -3;
/** How long a peak marker holds before it falls, and how fast it falls. */
export const PEAK_HOLD_MS = 1500;
export const PEAK_FALL_DB_PER_SEC = 20;

export type LevelZone = 'ok' | 'hot' | 'clip';

/** Bar width in percent of the scale, 0-100. No signal is an empty bar. */
export function LevelPercent(db: number | null | undefined): number {
  if (db == null || !Number.isFinite(db)) return 0;
  const Clamped = Math.min(0, Math.max(METER_FLOOR_DB, db));
  return Math.round(((Clamped - METER_FLOOR_DB) / -METER_FLOOR_DB) * 1000) / 10;
}

export function LevelZoneOf(db: number | null | undefined): LevelZone {
  if (db == null) return 'ok';
  if (db >= CLIP_DB) return 'clip';
  if (db >= HOT_DB) return 'hot';
  return 'ok';
}

/** `-18.5 dB`, or `−∞` for no signal. */
export function FormatLevel(db: number | null | undefined): string {
  if (db == null || !Number.isFinite(db)) return '−∞';
  return `${db.toFixed(1)} dB`;
}

/** `-6.0`, `+3.5`, `0.0` or `−∞`, as a fader readout; `-` before it is read. */
export function FormatFader(fader: number | null | undefined): string {
  if (fader === undefined) return '-';
  if (fader === null || !Number.isFinite(fader)) return '−∞';
  return `${fader > 0 ? '+' : ''}${fader.toFixed(1)}`;
}

export interface PeakState {
  db: number | null;
  /** When the held value was set (ms, any monotonic clock). */
  at: number;
}

/**
 * The peak marker after a new reading: a louder reading takes over at once; a
 * quieter one leaves the marker where it is for PEAK_HOLD_MS, then lets it fall
 * at PEAK_FALL_DB_PER_SEC until it meets the level.
 */
export function NextPeak(prev: PeakState | undefined, db: number | null, now: number): PeakState {
  if (!prev || prev.db == null) return { db, at: now };
  if (db != null && db >= prev.db) return { db, at: now };
  const Held = now - prev.at;
  if (Held <= PEAK_HOLD_MS) return prev;
  const Fallen = prev.db - ((Held - PEAK_HOLD_MS) / 1000) * PEAK_FALL_DB_PER_SEC;
  const Floor = db == null ? METER_FLOOR_DB : db;
  if (Fallen <= Floor) return { db, at: now };
  return { db: Fallen, at: prev.at };
}

/** The line under a check's meters: Live, Connecting..., or why not. */
export function LiveLevelsStatus(check: MonitorLiveLevelsCheck): {
  text: string;
  kind: 'live' | 'connecting' | 'problem';
} {
  if (check.State === 'live') return { text: 'Live', kind: 'live' };
  if (check.State === 'connecting') return { text: 'Connecting...', kind: 'connecting' };
  return { text: check.Message || 'Levels unavailable', kind: 'problem' };
}

/** A check's channels in their groups ("Inputs", "Outputs"), keeping their order. */
export function GroupChannels<T extends { Group: string }>(
  channels: readonly T[]
): Array<{ name: string; channels: T[] }> {
  const Groups: Array<{ name: string; channels: T[] }> = [];
  for (const Channel of channels) {
    const Name = Channel.Group || '';
    const Last = Groups[Groups.length - 1];
    if (Last && Last.name === Name) Last.channels.push(Channel);
    else Groups.push({ name: Name, channels: [Channel] });
  }
  return Groups;
}

// --- Live control ------------------------------------------------------------
// A channel with Control on carries a fader and a mute the operator may move.
// The fader runs from −60.5 to +10 dB in 0.5 dB steps, as on the desk, and its
// bottom step is −∞ (sent as null): the console's own fader has an off
// position below its last marked level, and a phone must be able to reach it.

export const FADER_MIN = -60.5;
export const FADER_MAX = 10;
export const FADER_STEP = 0.5;
/** At most one fader change goes out per this many ms while it is being dragged. */
export const FADER_SEND_INTERVAL_MS = 100;
/** After a move, pushed readings leave the control alone for this long, so it does not jump back. */
export const FADER_HOLD_AFTER_MOVE_MS = 1500;

/** Where a fader level sits on the slider scale; −∞ (or unread) is the bottom step. */
export function FaderToSlider(fader: number | null | undefined): number {
  if (fader == null || !Number.isFinite(fader)) return FADER_MIN;
  return Math.min(FADER_MAX, Math.max(FADER_MIN + FADER_STEP, fader));
}

/** The level a slider position sends: snapped to a step, the bottom step being −∞ (null). */
export function SliderToFader(position: number): number | null {
  if (!Number.isFinite(position) || position <= FADER_MIN + FADER_STEP / 2) return null;
  const Snapped = Math.round(position / FADER_STEP) * FADER_STEP;
  return Math.min(FADER_MAX, Math.max(FADER_MIN + FADER_STEP, Snapped));
}

/** A slider position as a fraction of its travel, 0 (−∞) to 1 (+10). */
export function SliderFraction(position: number): number {
  return Math.min(1, Math.max(0, (position - FADER_MIN) / (FADER_MAX - FADER_MIN)));
}

/** The slider position at a fraction of its travel. */
export function FractionToSlider(fraction: number): number {
  const F = Math.min(1, Math.max(0, fraction));
  return FADER_MIN + F * (FADER_MAX - FADER_MIN);
}

/** One step up or down from a level, for the − / + buttons. −∞ steps up to the first mark. */
export function StepFader(fader: number | null | undefined, direction: 1 | -1, step = FADER_STEP) {
  const From = FaderToSlider(fader);
  return SliderToFader(From + direction * step);
}

/** Levels worth jumping straight to: unity, the usual working range, and off. */
export const FADER_PRESETS: Array<number | null> = [null, -40, -20, -10, -6, 0];

interface Clock {
  now(): number;
  setTimeout(run: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const RealClock: Clock = {
  now: () => Date.now(),
  setTimeout: (run, ms) => setTimeout(run, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * Sends a dragged value no more than once per interval, and the last one always.
 *
 * `update` while dragging sends at once if the interval has passed since the
 * last send, otherwise schedules the newest value for when it has (replacing
 * any value already waiting). `finish` cancels anything waiting and sends the
 * final value straight away, marked final, so the device ends exactly where
 * the finger left it.
 */
export function CreateThrottledSender<T>(
  send: (value: T, final: boolean) => void,
  intervalMs = FADER_SEND_INTERVAL_MS,
  clock: Clock = RealClock
) {
  let LastSentAt = -Infinity;
  let Waiting: unknown = null;
  const Cancel = () => {
    if (Waiting != null) clock.clearTimeout(Waiting);
    Waiting = null;
  };
  const Send = (value: T, final: boolean) => {
    LastSentAt = clock.now();
    send(value, final);
  };
  return {
    update(value: T) {
      Cancel();
      const Wait = intervalMs - (clock.now() - LastSentAt);
      if (Wait <= 0) Send(value, false);
      else
        Waiting = clock.setTimeout(() => {
          Waiting = null;
          Send(value, false);
        }, Wait);
    },
    finish(value: T) {
      Cancel();
      Send(value, true);
    },
    cancel: Cancel,
  };
}
