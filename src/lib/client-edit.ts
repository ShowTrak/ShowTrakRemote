// What a client's editors send, decided without React.
//
// The rules are the desk's (ShowTrakServer's src/UI/js/app/lib/client-info-edit.ts)
// and the server's (ClientUpdatePayload in src/Modules/IPCValidation), so a
// value this app refuses is one the server would refuse too, and the operator
// learns it before the round trip rather than from an error after it.
//
// One deliberate difference from the desk: an update carries only what the
// operator changed. The desk always sends Nickname, GroupID and the grace
// period, which silently reverts a change someone else made at the desk while
// its editor was open. A phone is exactly where an editor is left open, so here
// a field the operator did not touch is a field this app does not send.

/** Mirrors MIN_LAUNCH_DELAY_SECONDS in the server's ClientUpdatePayload validator. */
export const MIN_LAUNCH_DELAY_SECONDS = 10;
/** Mirrors MIN/MAX_OFFLINE_GRACE_SECONDS in the server's ClientManager/offline-grace. */
export const MIN_OFFLINE_GRACE_SECONDS = 0;
export const MAX_OFFLINE_GRACE_SECONDS = 10;
/** Mirrors MAX_UNASSIGNED_CLIENTS_PER_REQUEST. */
export const MAX_UNASSIGNED_CLIENTS = 64;

const SLUG_PATTERN = /^[A-Za-z0-9_-]+$/;
const SCRIPT_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

// --- Info ----------------------------------------------------------------------

/** The editable fields of a client, as the record on the server holds them. */
export interface ClientRecord {
  Nickname?: string | null;
  Hostname?: string | null;
  Slug?: string | null;
  GroupID?: number | null;
  RunOnLaunchScriptID?: string | null;
  RunOnLaunchDelaySeconds?: number | null;
  OfflineGraceSeconds?: number | null;
  Integrated?: boolean | null;
}

/** The editor's state: what the operator typed and picked, as text where typed. */
export interface ClientDraft {
  Nickname: string;
  Slug: string;
  GroupID: number | null;
  /** null is no script. */
  RunOnLaunchScriptID: string | null;
  /** Typed; only meaningful while a script is chosen. */
  RunOnLaunchDelaySeconds: string;
  /** null inherits the server's default. */
  OfflineGraceSeconds: number | null;
}

/** The editor's starting state, from the full record (GetClient). */
export function DraftFromRecord(record: ClientRecord): ClientDraft {
  return {
    Nickname: record.Nickname || record.Hostname || '',
    Slug: record.Slug || '',
    GroupID: record.GroupID ?? null,
    RunOnLaunchScriptID: record.RunOnLaunchScriptID || null,
    RunOnLaunchDelaySeconds: String(record.RunOnLaunchDelaySeconds ?? MIN_LAUNCH_DELAY_SECONDS),
    OfflineGraceSeconds:
      typeof record.OfflineGraceSeconds === 'number' ? record.OfflineGraceSeconds : null,
  };
}

export type DraftErrors = Partial<Record<keyof ClientDraft, string>>;

/** What is wrong with a draft, per field. Empty when it can be saved. */
export function ValidateDraft(draft: ClientDraft, integrated: boolean): DraftErrors {
  const Errors: DraftErrors = {};
  const Nickname = draft.Nickname.trim();
  if (Nickname.length > 64) Errors.Nickname = 'At most 64 characters.';
  const Slug = draft.Slug.trim();
  if (!Slug) Errors.Slug = 'A slug is required.';
  else if (Slug.length > 64) Errors.Slug = 'At most 64 characters.';
  else if (!SLUG_PATTERN.test(Slug)) Errors.Slug = 'Letters, numbers, - and _ only.';
  if (
    draft.OfflineGraceSeconds !== null &&
    (!Number.isInteger(draft.OfflineGraceSeconds) ||
      draft.OfflineGraceSeconds < MIN_OFFLINE_GRACE_SECONDS ||
      draft.OfflineGraceSeconds > MAX_OFFLINE_GRACE_SECONDS)
  ) {
    Errors.OfflineGraceSeconds = `From ${MIN_OFFLINE_GRACE_SECONDS} to ${MAX_OFFLINE_GRACE_SECONDS} seconds.`;
  }
  if (!integrated && draft.RunOnLaunchScriptID) {
    if (!SCRIPT_ID_PATTERN.test(draft.RunOnLaunchScriptID)) {
      Errors.RunOnLaunchScriptID = 'That script cannot be run on launch.';
    }
    const Text = draft.RunOnLaunchDelaySeconds.trim();
    const Delay = Number(Text);
    if (!Text || !Number.isInteger(Delay) || Delay < MIN_LAUNCH_DELAY_SECONDS) {
      Errors.RunOnLaunchDelaySeconds = `At least ${MIN_LAUNCH_DELAY_SECONDS} seconds, so the launch can be cancelled.`;
    }
  }
  return Errors;
}

/**
 * The UpdateClient payload for a draft. Null when there is nothing to send.
 *
 * `baseline` is the record the editor opened on; `current` is the record as it
 * is NOW (re-read just before saving). A field travels only when the operator
 * changed it (it differs from the baseline) and it differs from what is now
 * stored, so a field someone changed at the desk meanwhile is left alone.
 *
 * - An emptied nickname falls back to the hostname, as on the desk.
 * - Launch fields never travel for an SDK client: the server rejects them.
 * - The launch script and its delay travel together whenever either changed
 *   while a script is set, because the server only checks the delay's minimum
 *   when the script is in the same request.
 */
export function BuildClientUpdate(
  draft: ClientDraft,
  baseline: ClientRecord,
  current: ClientRecord = baseline
): Record<string, unknown> | null {
  const Before = DraftFromRecord(baseline);
  const Now = DraftFromRecord(current);
  const Payload: Record<string, unknown> = {};

  const Nickname = draft.Nickname.trim() || current.Hostname || '';
  if (draft.Nickname.trim() !== Before.Nickname.trim() && Nickname && Nickname !== Now.Nickname) {
    Payload.Nickname = Nickname;
  }
  const Slug = draft.Slug.trim();
  if (Slug && Slug !== Before.Slug && Slug !== Now.Slug) Payload.Slug = Slug;
  if (draft.GroupID !== Before.GroupID && draft.GroupID !== Now.GroupID) {
    Payload.GroupID = draft.GroupID;
  }
  if (
    draft.OfflineGraceSeconds !== Before.OfflineGraceSeconds &&
    draft.OfflineGraceSeconds !== Now.OfflineGraceSeconds
  ) {
    Payload.OfflineGraceSeconds = draft.OfflineGraceSeconds;
  }

  if (!current.Integrated) {
    const Script = draft.RunOnLaunchScriptID || null;
    const Delay = Script
      ? Math.max(
          MIN_LAUNCH_DELAY_SECONDS,
          parseInt(draft.RunOnLaunchDelaySeconds, 10) || MIN_LAUNCH_DELAY_SECONDS
        )
      : null;
    const Touched =
      Script !== Before.RunOnLaunchScriptID ||
      (!!Script && draft.RunOnLaunchDelaySeconds.trim() !== Before.RunOnLaunchDelaySeconds);
    const Differs =
      Script !== (current.RunOnLaunchScriptID || null) ||
      (!!Script && Delay !== (current.RunOnLaunchDelaySeconds ?? null));
    if (Touched && Differs) {
      Payload.RunOnLaunchScriptID = Script;
      Payload.RunOnLaunchDelaySeconds = Delay;
    }
  }
  return Object.keys(Payload).length ? Payload : null;
}

/** "Use default", "Offline immediately", "1 second", "4 seconds". */
export function GraceLabel(seconds: number | null): string {
  if (seconds === null) return 'Use default';
  if (seconds <= 0) return 'Offline immediately';
  return seconds === 1 ? '1 second' : `${seconds} seconds`;
}

/** The grace period's choices, in order: inherit, then 0–10 s. */
export function GraceOptions(): Array<{ value: number; label: string }> {
  const Options = [{ value: -1, label: GraceLabel(null) }];
  for (let S = MIN_OFFLINE_GRACE_SECONDS; S <= MAX_OFFLINE_GRACE_SECONDS; S += 1) {
    Options.push({ value: S, label: GraceLabel(S) });
  }
  return Options;
}

// --- Variables -----------------------------------------------------------------

export interface VariableRow {
  VariableID: number | string;
  Value: string | null;
}

/**
 * The Variables map for UpdateClient: only rows whose value changed. An
 * emptied field is null ("inherit the default"), never '', which would pin the
 * client to an empty value and stop it following the default. Null when
 * nothing changed.
 */
export function BuildVariablesUpdate(
  rows: readonly VariableRow[],
  typed: Readonly<Record<string, string>>
): Record<string, string | null> | null {
  const Out: Record<string, string | null> = {};
  for (const Row of rows) {
    const Key = String(Row.VariableID);
    if (!(Key in typed)) continue;
    const Next = typed[Key] === '' ? null : typed[Key]!;
    if (Next !== (Row.Value ?? null)) Out[Key] = Next;
  }
  return Object.keys(Out).length ? Out : null;
}

// --- Wake on LAN ---------------------------------------------------------------

const ZERO_MAC = '00:00:00:00:00:00';

/** Upper-case colon form, or null when not a 48-bit MAC. Mirrors the server's MacAddress module. */
export function NormaliseMac(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const Hex = String(value)
    .trim()
    .replace(/[:\-.\s]/g, '')
    .toUpperCase();
  if (Hex.length !== 12 || /[^0-9A-F]/.test(Hex)) return null;
  return (Hex.match(/.{2}/g) as string[]).join(':');
}

interface ReportedInterface {
  name?: unknown;
  addresses?: Array<{ mac?: unknown; internal?: unknown } | null> | null;
}

interface StatusInterface {
  Name?: unknown;
  MAC?: unknown;
  Internal?: unknown;
}

/**
 * The MACs "Add addresses from client" offers: every MAC on the client's
 * reported interfaces that the OS does not mark internal, except the all-zero
 * one (which belongs to no hardware) and those already on the list. Read from
 * the raw interface report, falling back to the network status for a client
 * that sends only that.
 */
export function MacsFromClient(
  client: {
    NetworkInterfaces?: readonly ReportedInterface[] | null;
    NetworkStatus?: { Interfaces?: readonly StatusInterface[] | null } | null;
    MacAddresses?: ReadonlyArray<{ MacAddress?: unknown } | null> | null;
  },
  extra: readonly string[] = []
): Array<{ mac: string; interfaceName: string | null }> {
  const Seen = new Set<string>();
  for (const Entry of client.MacAddresses || []) {
    const Mac = NormaliseMac(Entry?.MacAddress);
    if (Mac) Seen.add(Mac);
  }
  for (const Mac of extra) {
    const Normal = NormaliseMac(Mac);
    if (Normal) Seen.add(Normal);
  }
  const Out: Array<{ mac: string; interfaceName: string | null }> = [];
  const Offer = (Raw: unknown, Name: unknown, Internal: unknown) => {
    if (Internal) return;
    const Mac = NormaliseMac(Raw);
    if (!Mac || Mac === ZERO_MAC || Seen.has(Mac)) return;
    Seen.add(Mac);
    Out.push({ mac: Mac, interfaceName: Name ? String(Name) : null });
  };
  for (const Interface of client.NetworkInterfaces || []) {
    if (!Interface) continue;
    for (const Address of Interface.addresses || []) {
      if (Address) Offer(Address.mac, Interface.name, Address.internal);
    }
  }
  for (const Interface of client.NetworkStatus?.Interfaces || []) {
    if (Interface) Offer(Interface.MAC, Interface.Name, Interface.Internal);
  }
  return Out;
}

// --- Unassigned clients --------------------------------------------------------

/** The CreateUnassignedClients payload, or what is wrong with the form. */
export function BuildUnassignedRequest(
  name: string,
  count: string
): { payload: { Name: string; Count: number } } | { error: string } {
  const Name = name.trim();
  if (!Name) return { error: 'Give the slots a name.' };
  if (Name.length > 64) return { error: 'The name can be at most 64 characters.' };
  const Count = Number(count.trim());
  if (!Number.isInteger(Count) || Count < 1 || Count > MAX_UNASSIGNED_CLIENTS) {
    return { error: `Create from 1 to ${MAX_UNASSIGNED_CLIENTS} at a time.` };
  }
  return { payload: { Name, Count } };
}
