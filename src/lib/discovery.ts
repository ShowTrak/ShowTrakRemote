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
//   directly and no API to read its state - the prompt appears on first browse,
//   and if it is denied, browsing simply returns nothing, forever, with no
//   error. So "found nothing" is ambiguous and must never be presented as
//   "there are no servers".
//
//   Android needs the DNSSD backend, not the default NsdManager one. See
//   ANDROID_IMPL below - the default silently returns EMPTY TXT records, which
//   for this app means every server is found and then discarded.
//
//   The Android emulator is NAT'd away from the host's network entirely, so
//   discovery finds nothing there however correct the code is.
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
  scan(type: string, protocol: string, domain?: string, implType?: string): void;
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
/**
 * Android's mDNS backend. `DNSSD` (rx2dnssd), NOT the library's `NSD` default.
 *
 * react-native-zeroconf's NsdManager implementation decodes every TXT value with
 * `new String(bytes, "UTF_8")`. Java's charset is spelled `UTF-8`, with a
 * hyphen - so that call throws UnsupportedEncodingException for EVERY key, the
 * exception is swallowed into an error event, and the TXT map arrives empty.
 *
 * Empty TXT is fatal here rather than merely lossy: the server's identity lives
 * in TXT, and a record without one is dropped (there would be no stable key to
 * remember it by). The symptom is exact and was reported as such - iOS finds
 * servers, Android finds none - because iOS resolves TXT through a different
 * native path that has no such bug.
 *
 * DNSSD reads the same values as strings directly and is unaffected. It also
 * happens to be the more reliable of the two across OEMs.
 */
const ANDROID_IMPL = 'DNSSD';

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
    // would crash any environment without the native side present - including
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
    // the list be rebuilt by the next scan - a stale row for a few seconds is
    // better than dropping the wrong server because two names collided.
  });

  Instance.on('error', () => {
    // Interface flaps are routine on venue networks. Surfacing each one as an
    // error would train the operator to ignore the error UI.
  });

  try {
    Instance.addDeviceListeners();
    // The domain argument has to be passed explicitly to reach the fourth: it is
    // the library's own default, restated here only so implType can follow it.
    Instance.scan(SERVICE_TYPE, 'tcp', 'local.', ANDROID_IMPL);
  } catch {
    return () => {};
  }

  return () => {
    try {
      Instance.stop();
      Instance.removeDeviceListeners();
      Instance.removeAllListeners();
    } catch {
      /* intentional: teardown is best effort - the screen is going away anyway */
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
      'in Settings - if it was denied, discovery stays silent with no error. ' +
      'Some venue networks also block multicast, so use Enter address manually.'
    );
  }
  return (
    'Nothing found yet. Discovery needs this device and the server on the same Wi-Fi ' +
    'network - a wired server on a different VLAN will not appear, and an emulator ' +
    'never will. Use Enter address manually.'
  );
}
