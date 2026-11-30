// An execution's console, as text - what the console sheet shows.
//
// The rules are the desktop's (ShowTrakServer's execution-console-format.ts), so
// the same run reads the same on the desk and on a phone: stages, tails and
// results each start a fresh line stamped with the time, and script output is
// shown exactly as the machine printed it. Pure, so the rules can be tested
// without booting React Native.

import type { ExecutionLogEntry, ExecutionOutputView } from '@showtrak/server-sdk';

export type ConsoleStyle = 'stage' | 'stdout' | 'stderr' | 'tail' | 'ok' | 'error';

/** How one entry is shown: its text, a style, and whether it is its own line. */
export interface ConsoleSegment {
  Text: string;
  Style: ConsoleStyle;
  /** Stages, tails and results always start on a fresh line; output does not. */
  OwnLine: boolean;
}

/** How often the open console asks for more. The desktop's 500ms. */
export const CONSOLE_POLL_MS = 500;

/** The most console text kept on screen. The server already caps each history. */
export const MAX_CONSOLE_CHARS = 512 * 1024;

/** hh:mm:ss in local time. */
export function FormatConsoleTime(time: number): string {
  const D = new Date(time);
  const Pad = (N: number) => String(N).padStart(2, '0');
  return `${Pad(D.getHours())}:${Pad(D.getMinutes())}:${Pad(D.getSeconds())}`;
}

export function FormatConsoleEntry(entry: ExecutionLogEntry): ConsoleSegment {
  const At = FormatConsoleTime(entry.Time);
  switch (entry.Kind) {
    case 'stdout':
      return { Text: entry.Text, Style: 'stdout', OwnLine: false };
    case 'stderr':
      return { Text: entry.Text, Style: 'stderr', OwnLine: false };
    case 'tail':
      return { Text: entry.Text, Style: 'tail', OwnLine: true };
    case 'result':
      return entry.Error
        ? { Text: `[${At}] Failed: ${entry.Text}`, Style: 'error', OwnLine: true }
        : { Text: `[${At}] Completed`, Style: 'ok', OwnLine: true };
    case 'stage':
    default:
      return { Text: `[${At}] ${entry.Text}`, Style: 'stage', OwnLine: true };
  }
}

/** Runs of console text in one style, ready to render as nested Text. */
export interface ConsoleRun {
  Text: string;
  Style: ConsoleStyle;
}

export interface ConsoleBuffer {
  Runs: ConsoleRun[];
  Chars: number;
  EndsWithNewline: boolean;
  /** Whether a tail entry was seen: the sign of a client too old to stream. */
  SawTail: boolean;
  /** Text was dropped from the front to stay under MAX_CONSOLE_CHARS. */
  Clipped: boolean;
}

export const EMPTY_CONSOLE: ConsoleBuffer = {
  Runs: [],
  Chars: 0,
  EndsWithNewline: true,
  SawTail: false,
  Clipped: false,
};

/**
 * Add entries to a console, returning a new buffer.
 *
 * Own-line segments get a newline before them when the console does not already
 * end on one, and after them always, exactly as the desktop's view inserts them.
 * Adjacent text in the same style joins one run, so a chatty script is a handful
 * of runs rather than thousands of Text nodes.
 */
export function AppendConsole(
  buffer: ConsoleBuffer,
  entries: readonly ExecutionLogEntry[],
  maxChars = MAX_CONSOLE_CHARS
): ConsoleBuffer {
  if (!entries.length) return buffer;
  const Runs = buffer.Runs.slice();
  let { Chars, EndsWithNewline, SawTail, Clipped } = buffer;

  for (const Entry of entries) {
    if (Entry.Kind === 'tail') SawTail = true;
    const Segment = FormatConsoleEntry(Entry);
    if (!Segment.Text) continue;
    let Value = Segment.Text;
    if (Segment.OwnLine) {
      if (!EndsWithNewline && Chars > 0) Value = `\n${Value}`;
      if (!Value.endsWith('\n')) Value += '\n';
    }
    const Last = Runs[Runs.length - 1];
    if (Last && Last.Style === Segment.Style)
      Runs[Runs.length - 1] = { ...Last, Text: Last.Text + Value };
    else Runs.push({ Text: Value, Style: Segment.Style });
    Chars += Value.length;
    EndsWithNewline = Value.endsWith('\n');
  }

  // Drop from the front, keeping the newest output, once over the cap.
  while (Chars > maxChars) {
    const Over = Chars - maxChars;
    const First = Runs[0];
    if (!First) break;
    if (First.Text.length <= Over) {
      Runs.shift();
      Chars -= First.Text.length;
    } else {
      Runs[0] = { ...First, Text: First.Text.slice(Over) };
      Chars -= Over;
    }
    Clipped = true;
  }

  return { Runs, Chars, EndsWithNewline, SawTail, Clipped };
}

/**
 * Notes shown above the console to explain what it cannot show. `internal` is
 * true for server-side actions (Wake on LAN, deployments ...), which have no
 * console of their own, so the "older client" note never applies to them.
 */
export function ConsoleNotes(
  view: Pick<ExecutionOutputView, 'Trimmed' | 'HasStreamOutput' | 'ClientTruncated'>,
  context: { internal: boolean; sawTail: boolean; clipped?: boolean }
): string[] {
  const Notes: string[] = [];
  if (view.Trimmed || context.clipped)
    Notes.push('Earlier output was trimmed to keep the history small.');
  if (view.ClientTruncated)
    Notes.push('The client stopped sending output after reaching its limit for one run.');
  if (!context.internal && !view.HasStreamOutput && context.sawTail)
    Notes.push(
      'This client only reports its latest output line. Update ShowTrak Client to see the full console.'
    );
  return Notes;
}

/** The console's status chip. Queued and running are both Pending on the wire. */
export function ConsoleStatusLabel(status: ExecutionOutputView['Status'] | null): string {
  if (status === 'Pending') return 'Running';
  return status || 'Loading';
}
