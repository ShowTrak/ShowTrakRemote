// mDNS browsing.
//
// The SDK owns the SHAPE of a discovered server and the rules for reading a TXT
// record; this file owns only the platform-specific act of browsing. Keeping
// those apart means the parsing is unit-testable without a network, and every
// ShowTrak integration agrees on what a record means.
//
// Two things about mDNS on mobile that shape everything below:
//
//   iOS 14+ requires the Local Network permission. There is no API to ask for it
//   directly and no API to read its state — the prompt appears on first browse,
//   and if it is denied, browsing simply returns nothing, forever, with no
//   error. So "found nothing" is ambiguous and must never be presented as
//   "there are no servers".
//
//   Android's NsdManager is unreliable across OEMs, and the emulator is NAT'd
//   away from the host's network entirely, so discovery there finds nothing even
//   when everything is configured correctly.
//
// Both roads lead to the same conclusion: manual entry is not a fallback, it is
// a first-class path.

import { Platform } from 'react-native';
import { ParseServiceTxt, SERVICE_TYPE, type DiscoveredServer } from '@showtrak/server-sdk';

export type { DiscoveredServer };

/** How long to browse before telling the user nothing turned up. */
export const DISCOVERY_HINT_DELAY_MS = 6000;

type Listener = (servers: DiscoveredServer[]) => void;

interface ZeroconfLike {
  scan(type: string, protocol: string): void;
  stop(): void;
  removeDeviceListeners(): void;
  addDeviceListeners(): void;
  on(event: string, handler: (...args: never[]) => void): void;
  removeAllListeners(): void;
}

/**
 * Browse for ShowTrak servers until stopped.
 *
 * Returns a stop function. Results accumulate and are re-emitted whole on every
 * change, so a caller can render straight from the callback without diffing.
 */
export function StartDiscovery(onChange: Listener): () => void {
  const Found = new Map<string, DiscoveredServer>();
  let Instance: ZeroconfLike;

  const Emit = () => {
    // Stable order, so a list does not reshuffle under a thumb mid-tap as
    // records arrive.
    onChange([...Found.values()].sort((A, B) => A.name.localeCompare(B.name)));
  };

  try {
    // Required lazily: the module is native, so importing it at module scope
    // would crash any environment without the native side present — including
    // the unit tests, which have no business booting a discovery stack.
    const Zeroconf = require('react-native-zeroconf').default;
    Instance = new Zeroconf() as ZeroconfLike;
  } catch {
    // No native module (Expo Go, a web preview, a test run). Discovery is simply
    // unavailable; manual entry still works, which is why this is not fatal.
    return () => {};
  }

  Instance.on('resolved', (service: unknown) => {
    const Server = ParseServiceTxt(service as never);
    if (!Server) return;
    Found.set(Server.identity, Server);
    Emit();
  });

  Instance.on('remove', () => {
    // The library reports removals by service NAME, which is not the key used
    // here. Rather than keep a second index, treat a removal as a reason to let
    // the list be rebuilt by the next scan — a stale row for a few seconds is
    // better than dropping the wrong server because two names collided.
  });

  Instance.on('error', () => {
    // Interface flaps are routine on venue networks. Surfacing each one as an
    // error would train the operator to ignore the error UI.
  });

  try {
    Instance.addDeviceListeners();
    Instance.scan(SERVICE_TYPE, 'tcp');
  } catch {
    return () => {};
  }

  return () => {
    try {
      Instance.stop();
      Instance.removeDeviceListeners();
      Instance.removeAllListeners();
    } catch {
      /* intentional: teardown is best effort — the screen is going away anyway */
    }
  };
}

/**
 * What to tell someone who has been staring at an empty list.
 *
 * Deliberately specific per platform. "No servers found" is true and useless;
 * the actual cause is almost always one of a small set of known things, and
 * naming them is the difference between the operator fixing it in ten seconds
 * and concluding the app does not work.
 */
export function EmptyDiscoveryHint(): string {
  if (Platform.OS === 'ios') {
    return (
      'Nothing found yet. Check that Local Network access is allowed for ShowTrak Remote ' +
      'in Settings — if it was denied, discovery stays silent with no error. ' +
      'Some venue networks also block multicast, so use Enter address manually.'
    );
  }
  return (
    'Nothing found yet. Discovery needs the phone and the server on the same network, ' +
    'and does not work at all in an emulator. Use Enter address manually.'
  );
}
