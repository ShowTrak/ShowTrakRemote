// The dummy client and FreeKiosk terminal editors' rules, and the monitor
// action favourites' matching, kept free of React so they can be tested alone.
//
// The limits are the server's (ShowTrakServer's dummy-validators.ts and
// freekiosk-validators.ts, plus the managers' clamps), checked here first so
// the operator is told what to fix before anything is sent rather than after.

// --- Dummy clients ---------------------------------------------------------------

export const DUMMY_INTERVAL_MIN_S = 5;
export const DUMMY_INTERVAL_MAX_S = 300;

export interface DummyDraft {
  /** Its slug and API / OSC address. */
  DummyID: string;
  Nickname: string;
  /** Seconds, as the editor shows it; the server stores milliseconds. */
  IntervalSeconds: number | null;
  GroupID: number | null;
}

export function DummyDraftOf(source: {
  DummyID?: string | null;
  Nickname?: string | null;
  Interval?: number | null;
  GroupID?: number | null;
}): DummyDraft {
  return {
    DummyID: source.DummyID || '',
    Nickname: source.Nickname || '',
    IntervalSeconds: Math.round((Number(source.Interval) || 30_000) / 1000),
    GroupID: source.GroupID ?? null,
  };
}

/** Why a dummy cannot be saved yet, or null. */
export function ValidateDummy(draft: DummyDraft): string | null {
  const ID = draft.DummyID.trim();
  if (!ID) return 'Enter an ID.';
  if (ID.length > 64) return 'The ID can be at most 64 characters.';
  if (!/^[A-Za-z0-9_-]+$/.test(ID)) return 'The ID may only contain letters, numbers, - and _.';
  const Name = draft.Nickname.trim();
  if (!Name) return 'Enter a title.';
  if (Name.length > 64) return 'The title can be at most 64 characters.';
  const S = draft.IntervalSeconds;
  if (S == null || !Number.isFinite(S) || S < DUMMY_INTERVAL_MIN_S || S > DUMMY_INTERVAL_MAX_S) {
    return `The heartbeat interval must be between ${DUMMY_INTERVAL_MIN_S} and ${DUMMY_INTERVAL_MAX_S} seconds.`;
  }
  return null;
}

/** The Create/UpdateDummyClient payload. Every field, every time. */
export function DummyPayload(draft: DummyDraft): Record<string, unknown> {
  return {
    DummyID: draft.DummyID.trim(),
    Nickname: draft.Nickname.trim(),
    Interval: Math.round((draft.IntervalSeconds ?? 30) * 1000),
    GroupID: draft.GroupID ?? null,
  };
}

// --- FreeKiosk terminals -----------------------------------------------------------

export type KioskDisplayMode = 'webview' | 'external_app' | 'media_player';
export const KIOSK_DISPLAY_MODES: Array<{ value: KioskDisplayMode; label: string }> = [
  { value: 'webview', label: 'WebView (a URL)' },
  { value: 'external_app', label: 'External app' },
  { value: 'media_player', label: 'Media player' },
];

export const KIOSK_POLL_MIN_S = 5;
export const KIOSK_POLL_MAX_S = 300;
export const KIOSK_TIMEOUT_MIN_S = 1;
export const KIOSK_TIMEOUT_MAX_S = 30;

/** What happens to the stored API key on save. The key itself is never read back. */
export type ApiKeyChange = 'keep' | 'set' | 'clear';

export interface KioskDraft {
  Nickname: string;
  Address: string;
  Port: number | null;
  ApiKey: string;
  ApiKeyChange: ApiKeyChange;
  /** Only an existing terminal has one to edit. */
  Slug: string;
  GroupID: number | null;
  PollSeconds: number | null;
  TimeoutSeconds: number | null;
  DisplayMode: KioskDisplayMode;
}

function ModeOf(settings: Record<string, unknown> | null | undefined): KioskDisplayMode {
  const Mode = String(settings?.DisplayMode ?? '');
  return Mode === 'external_app' || Mode === 'media_player' ? Mode : 'webview';
}

export function KioskDraftOf(source: {
  Nickname?: string | null;
  Address?: string | null;
  Port?: number | null;
  Slug?: string | null;
  GroupID?: number | null;
  Interval?: number | null;
  TimeoutMs?: number | null;
  Settings?: Record<string, unknown> | null;
}): KioskDraft {
  return {
    Nickname: source.Nickname || '',
    Address: source.Address || '',
    Port: Number(source.Port) || 8080,
    ApiKey: '',
    ApiKeyChange: 'keep',
    Slug: source.Slug || '',
    GroupID: source.GroupID ?? null,
    PollSeconds: Math.round((Number(source.Interval) || 30_000) / 1000),
    TimeoutSeconds: Math.round((Number(source.TimeoutMs) || 5000) / 1000),
    DisplayMode: ModeOf(source.Settings),
  };
}

/**
 * The address as the server wants it: bare. A pasted "http://10.0.0.5:8080/"
 * is the commonest mistake, so the scheme and a trailing slash are stripped
 * rather than refused; a real path is still refused by validation.
 */
export function CleanAddress(address: string): string {
  return address
    .trim()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
    .replace(/\/+$/, '');
}

/** Why a terminal cannot be saved yet, or null. */
export function ValidateKiosk(draft: KioskDraft): string | null {
  const Address = CleanAddress(draft.Address);
  if (!Address) return 'Enter an IP address or hostname.';
  if (Address.length > 255) return 'The address can be at most 255 characters.';
  if (Address.includes('/')) return 'The address must not contain a path.';
  if (draft.Nickname.trim().length > 64) return 'The title can be at most 64 characters.';
  const Port = draft.Port;
  if (Port == null || !Number.isInteger(Port) || Port < 1 || Port > 65535) {
    return 'The port must be a whole number between 1 and 65535.';
  }
  const Poll = draft.PollSeconds;
  if (
    Poll == null ||
    !Number.isFinite(Poll) ||
    Poll < KIOSK_POLL_MIN_S ||
    Poll > KIOSK_POLL_MAX_S
  ) {
    return `The poll interval must be between ${KIOSK_POLL_MIN_S} and ${KIOSK_POLL_MAX_S} seconds.`;
  }
  const Timeout = draft.TimeoutSeconds;
  if (
    Timeout == null ||
    !Number.isFinite(Timeout) ||
    Timeout < KIOSK_TIMEOUT_MIN_S ||
    Timeout > KIOSK_TIMEOUT_MAX_S
  ) {
    return `The request timeout must be between ${KIOSK_TIMEOUT_MIN_S} and ${KIOSK_TIMEOUT_MAX_S} seconds.`;
  }
  if (draft.ApiKeyChange === 'set' && !draft.ApiKey.trim()) return 'Enter the new API key.';
  if (draft.Slug.trim().length > 64) return 'The slug can be at most 64 characters.';
  return null;
}

/**
 * The Create/UpdateFreeKioskTerminal payload.
 *
 * `storedSettings` is a FRESH read of the terminal's settings (its alarm
 * conditions) for an update, or the generated defaults for a create: the server
 * replaces Settings whole, so the display mode is merged over them rather than
 * sent alone. The API key is sent only when it is being set or cleared — a
 * blank key leaves the stored one alone, which is the only thing a phone that
 * never sees the key can safely do with it.
 */
export function KioskPayload(
  draft: KioskDraft,
  storedSettings: Record<string, unknown> | null | undefined,
  existing: boolean
): Record<string, unknown> {
  const Address = CleanAddress(draft.Address);
  const Out: Record<string, unknown> = {
    Nickname: draft.Nickname.trim() || Address,
    Address,
    Port: draft.Port ?? 8080,
    Interval: Math.round((draft.PollSeconds ?? 30) * 1000),
    TimeoutMs: Math.round((draft.TimeoutSeconds ?? 5) * 1000),
    GroupID: draft.GroupID ?? null,
    Settings: { ...(storedSettings || {}), DisplayMode: draft.DisplayMode },
  };
  if (draft.ApiKeyChange === 'set' && draft.ApiKey.trim()) Out.ApiKey = draft.ApiKey.trim();
  if (draft.ApiKeyChange === 'clear' && existing) Out.ClearApiKey = true;
  if (existing && draft.Slug.trim()) Out.Slug = draft.Slug.trim();
  return Out;
}

// --- Monitor action favourites ---------------------------------------------------

export interface FavouriteView {
  FavouriteID?: number;
  Method: string;
  ActionID: string;
  Params?: Record<string, unknown> | null;
  Label?: string;
  Icon?: string;
  Weight?: number;
}

/**
 * Whether two parameter sets name the same favourite, compared the way the
 * server's canonical key does: per declared parameter, as strings. This only
 * decides whether a star draws lit; the server re-derives the identity when it
 * is pressed, so a disagreement can at worst show a stale star, never create a
 * duplicate.
 */
export function SameParams(
  keys: readonly string[],
  a: Record<string, unknown> | null | undefined,
  b: Record<string, unknown> | null | undefined
): boolean {
  return keys.every((Key) => {
    const Left = a?.[Key];
    const Right = b?.[Key];
    return String(Left == null ? '' : Left) === String(Right == null ? '' : Right);
  });
}

export function IsFavourite(
  favourites: readonly FavouriteView[],
  method: string,
  actionId: string,
  paramKeys: readonly string[],
  params: Record<string, unknown>
): boolean {
  return favourites.some(
    (Favourite) =>
      Favourite.Method === method &&
      Favourite.ActionID === actionId &&
      SameParams(paramKeys, Favourite.Params, params)
  );
}
