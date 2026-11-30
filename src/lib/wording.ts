// Wording that has to be right.
//
// Pulled out of the screens so it can be tested without a renderer (the repo
// runs no jsdom - same call as the server and desktop client). These are not
// cosmetic strings: each pairing failure points at a different person or action,
// and sending an operator to the wrong one mid-show is worse than saying nothing.

import type { PairErrorCode } from '@showtrak/server-sdk';

/**
 * What to tell someone whose pairing attempt failed, and - the part that
 * matters - who can fix it.
 *
 * `retryAfterMs` wins over the code because a lockout is the one state where the
 * remedy is purely "wait", and a countdown is the difference between a visibly
 * temporary block and an app that looks broken.
 */
export function PairFailureMessage(code: PairErrorCode | null, retryAfterMs = 0): string | null {
  if (retryAfterMs > 0) {
    return `Too many attempts. Try again in ${Math.ceil(retryAfterMs / 1000)}s.`;
  }
  switch (code) {
    case null:
    case undefined:
      return null;
    case 'invalid_pin':
      return 'That PIN was not accepted. Check the code under Web UI in the server’s Settings.';
    case 'code_expired':
      return 'That pairing code has expired. Show a fresh one on the server and scan again.';
    case 'rate_limited':
      return 'Too many attempts. Wait a moment and try again.';
    case 'pairing_disabled':
      return 'This server is not accepting new devices. Turn on “Allow ShowTrak Remote Pairing” in its Settings.';
    case 'sdk_disabled':
      return 'The control API is switched off on this server. Enable “SDK Control API” in its Settings.';
    case 'token_revoked':
      return 'This device was removed from the server. Pair again to reconnect.';
    case 'unreachable':
      return 'Could not reach that server. Check the address, and that the phone is on the same network.';
    default:
      // A newer server may refuse for a reason this build does not know. Saying
      // so plainly beats guessing a remedy that sends them somewhere useless.
      return 'Pairing failed. The server refused the request without saying why.';
  }
}

/**
 * How long ago, in the roughest terms that are still useful.
 *
 * Deliberately coarse: the question a history list answers is "is this the one I
 * used at the last show", not "was it 41 or 43 minutes ago".
 */
export function RelativeTime(at: number, now = Date.now()): string {
  if (!at || at > now) return 'never';
  const Minutes = Math.floor((now - at) / 60000);
  if (Minutes < 1) return 'just now';
  if (Minutes < 60) return `${Minutes}m ago`;
  const Hours = Math.floor(Minutes / 60);
  if (Hours < 24) return `${Hours}h ago`;
  return `${Math.floor(Hours / 24)}d ago`;
}

/** One line describing a discovered server, for the row under its name. */
export function DescribeServer(server: {
  host: string;
  port: number;
  version?: string;
  pinRequired: boolean;
}): string {
  const Parts = [`${server.host}:${server.port}`];
  if (server.version) Parts.push(`v${server.version}`);
  // Said up front so nobody taps into a keypad they were not expecting - or,
  // worse, hunts for a PIN that this workspace does not have.
  Parts.push(server.pinRequired ? 'PIN required' : 'No PIN');
  return Parts.join(' · ');
}

/**
 * The stale banner's line when the connection has failed.
 *
 * Socket.IO's own errors ("websocket error", "xhr poll error", "timeout") are
 * transport noise: they say which layer gave up, not what the operator can do.
 * Those all mean the server could not be reached, so they say that. A reason
 * the server itself gave ("Unauthorized", "Device revoked") is kept, because it
 * points somewhere specific.
 */
export function ConnectionErrorMessage(message: string | null | undefined): string {
  const Text = String(message || '').trim();
  if (
    !Text ||
    /websocket error|xhr poll error|xhr post error|transport (error|close)|timeout|econnrefused|network|server error|parser error/i.test(
      Text
    )
  ) {
    return "Can't reach the server - showing last known state";
  }
  return `${Text} - showing last known state`;
}
