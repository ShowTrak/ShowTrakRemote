// Remembered servers.
//
// Keyed on the server's IDENTITY, never its address. The server mints an
// identity token once per install and it survives restarts; a DHCP lease does
// not. Keying on host would mean a workspace that moved between shows looks like
// a brand-new server - and the stored device token for it would be orphaned,
// forcing a re-pair for no reason.
//
// The device token itself lives in SecureStore (Keychain / Android Keystore),
// not here. This file holds only what is safe to lose: names, last-known
// addresses, timestamps.

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

const HISTORY_KEY = 'showtrak.history.v1';

// SecureStore keys must be alphanumeric plus . - _ , so the identity (a UUID) is
// safe to interpolate, but it is sanitised anyway rather than trusting a value
// that arrived over an unauthenticated mDNS record.
function TokenKey(identity: string): string {
  return `showtrak.token.${identity.replace(/[^A-Za-z0-9._-]/g, '')}`;
}

export interface RememberedServer {
  identity: string;
  name: string;
  lastHost: string;
  lastPort: number;
  lastConnectedAt: number;
}

export async function ReadHistory(): Promise<RememberedServer[]> {
  try {
    const Raw = await AsyncStorage.getItem(HISTORY_KEY);
    if (!Raw) return [];
    const Parsed: unknown = JSON.parse(Raw);
    if (!Array.isArray(Parsed)) return [];
    // Most recent first: the server you used last is almost always the one you
    // want next, and on a phone the top row is the only one reachable one-handed.
    return (Parsed as RememberedServer[])
      .filter((Entry) => Entry && typeof Entry.identity === 'string' && Entry.identity)
      .sort((A, B) => (B.lastConnectedAt || 0) - (A.lastConnectedAt || 0));
  } catch {
    // A corrupt history is not worth surfacing - it is a convenience cache, and
    // discovery plus manual entry both still work without it.
    return [];
  }
}

async function WriteHistory(Entries: RememberedServer[]): Promise<void> {
  try {
    await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(Entries));
  } catch {
    /* intentional: losing the convenience cache must never fail a connection */
  }
}

export async function RememberServer(Entry: RememberedServer): Promise<void> {
  const Existing = await ReadHistory();
  const Without = Existing.filter((Candidate) => Candidate.identity !== Entry.identity);
  await WriteHistory([Entry, ...Without]);
}

export async function ForgetServer(identity: string): Promise<void> {
  const Existing = await ReadHistory();
  await WriteHistory(Existing.filter((Entry) => Entry.identity !== identity));
  await ClearDeviceToken(identity);
}

// --- Device tokens -----------------------------------------------------------

export async function ReadDeviceToken(identity: string): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(TokenKey(identity));
  } catch {
    return null;
  }
}

export async function SaveDeviceToken(identity: string, token: string): Promise<void> {
  await SecureStore.setItemAsync(TokenKey(identity), token);
}

/**
 * Drop a stored token.
 *
 * Called when the server tells us the device was revoked. Keeping it would mean
 * reconnecting forever against a credential that will never be accepted again,
 * which presents to the operator as an app that is simply broken.
 */
export async function ClearDeviceToken(identity: string): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(TokenKey(identity));
  } catch {
    /* intentional: an absent key is the desired end state either way */
  }
}
