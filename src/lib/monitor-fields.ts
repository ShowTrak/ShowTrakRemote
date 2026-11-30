// The monitor editor's rules, kept free of React so they can be tested alone.
//
// A check type (a "monitoring method") declares its own settings as a list of
// fields, and the server ships that list in GetMonitoringMethods. The desk
// draws its check editor from that list rather than from per-method code, and
// so does the phone: a method the server adds next year gets an editor here
// without an app update. Everything that decides what such a form shows and
// what it sends lives in this file - which fields are visible, what a field
// starts as, how a list or a channel grid is held, and the exact payload
// CreateMonitoringTarget and UpdateMonitoringTarget receive.
//
// The desk's source of truth is ShowTrakServer's
// src/UI/js/app/monitoring-editor/method-fields.ts and its index.ts, and the
// server's normaliser in src/Modules/MonitoringMethods; the comments below say
// where the phone follows them and why.

// --- The schema, as the server sends it -------------------------------------

export type FieldOptionSource = string | { value: string | number | boolean; label?: string };

export interface VisibleCondition {
  Key: string;
  Equals?: unknown;
  In?: unknown[];
}

export interface ChannelGroup {
  Prefix: string;
  Label: string;
  Count: number;
  ItemDefault?: string;
  /** The 'names' field whose entries label these channels. */
  NamesKey?: string;
}

export interface SettingField {
  Key: string;
  Label?: string;
  Type: string;
  Default?: unknown;
  Min?: number;
  Max?: number;
  Options?: FieldOptionSource[];
  ItemType?: 'string' | 'number';
  Count?: number;
  ItemDefault?: string;
  Groups?: ChannelGroup[];
  Advanced?: boolean;
  Required?: boolean;
  Note?: string;
  Sensitive?: boolean;
  VisibleWhen?: VisibleCondition | VisibleCondition[];
}

export interface MethodSchema {
  ID: string;
  Name: string;
  Description?: string;
  Info?: {
    Summary?: string;
    Setup?: string[];
    Links?: Array<{ Label: string; Url: string }>;
  } | null;
  Group?: string;
  DefaultInterval?: number;
  UsesAddress?: boolean;
  SupportsLatencyThreshold?: boolean;
  Settings?: SettingField[];
}

export type SettingValue = string | number | boolean | null | string[];
export type SettingValues = Record<string, SettingValue>;

/** A check type the picker offers when nothing else has been chosen. */
export const DEFAULT_METHOD = 'ping';

// The desk's picker order (METHOD_GROUP_ORDER, kept in sync with the server's
// GroupOrder). A group the server adds later still shows, after these.
export const METHOD_GROUP_ORDER = [
  'Show Control',
  'Lighting',
  'Sound',
  'Video',
  'Power',
  'Web Services',
  'Other',
];

/** Check types in their picker groups, in the desk's order; registration order within. */
export function GroupMethods<M extends Pick<MethodSchema, 'Group'>>(
  methods: readonly M[]
): Array<{ group: string; methods: M[] }> {
  const Grouped = new Map<string, M[]>();
  for (const Method of methods) {
    const Group = Method.Group || 'Other';
    const List = Grouped.get(Group);
    if (List) List.push(Method);
    else Grouped.set(Group, [Method]);
  }
  const Ordered = [
    ...METHOD_GROUP_ORDER.filter((Group) => Grouped.has(Group)),
    ...[...Grouped.keys()].filter((Group) => !METHOD_GROUP_ORDER.includes(Group)),
  ];
  return Ordered.map((Group) => ({ group: Group, methods: Grouped.get(Group) || [] }));
}

/** Whether a method reads the check's Address. Unknown methods are assumed to. */
export function UsesAddress(method: MethodSchema | undefined): boolean {
  return !method || method.UsesAddress !== false;
}

/** Whether a method reports a latency the degraded threshold could judge. */
export function SupportsLatency(method: MethodSchema | undefined): boolean {
  return !method || method.SupportsLatencyThreshold !== false;
}

// --- Fields ------------------------------------------------------------------

/** A select field's choices, as value/label strings. Stored values are always strings. */
export function FieldOptions(field: SettingField): Array<{ value: string; label: string }> {
  return (field.Options || []).map((Option) =>
    typeof Option === 'object' && Option !== null
      ? { value: String(Option.value), label: String(Option.label ?? Option.value) }
      : { value: String(Option), label: String(Option) }
  );
}

function IsTrue(value: unknown): boolean {
  if (typeof value === 'string') {
    const Text = value.trim().toLowerCase();
    return Text === 'true' || Text === '1' || Text === 'yes';
  }
  return !!value;
}

function Clamp(value: number, field: Pick<SettingField, 'Min' | 'Max'>): number {
  let Out = value;
  if (typeof field.Min === 'number' && Out < field.Min) Out = field.Min;
  if (typeof field.Max === 'number' && Out > field.Max) Out = field.Max;
  return Out;
}

function CountOf(raw: unknown): number {
  return Math.max(0, Math.min(256, Number(raw) | 0));
}

/** "Channel 3" from "Channel {n}" and 3. */
export function NumberedDefault(template: string | undefined, n: number): string {
  return String(template || '{n}').replace(/\{n\}/g, String(n));
}

/**
 * Channel IDs, normalised as the server does: only channels that exist, once
 * each, in group then channel order. With a single group a bare number is that
 * group's channel, so a setting saved when it was a list of numbers still reads.
 */
export function NormaliseChannels(field: SettingField, raw: unknown): string[] {
  const Groups = field.Groups || [];
  const Only = Groups.length === 1 ? Groups[0] : null;
  const Picked = new Set(
    (Array.isArray(raw) ? raw : []).map((Entry) => {
      const Text = String(Entry == null ? '' : Entry).trim();
      return Only && /^\d+$/.test(Text) ? `${Only.Prefix}:${Number(Text)}` : Text;
    })
  );
  const Out: string[] = [];
  for (const Group of Groups) {
    for (let N = 1; N <= CountOf(Group.Count); N++) {
      const ID = `${Group.Prefix}:${N}`;
      if (Picked.has(ID)) Out.push(ID);
    }
  }
  return Out;
}

/**
 * What a field holds while it is being edited, from its stored value (or its
 * default when nothing is stored).
 *
 * Numbers keep null for an empty box, so the operator can clear one; the
 * server substitutes the default for it on save, exactly as it does for the
 * desk.
 */
export function FieldValue(field: SettingField, stored: unknown): SettingValue {
  const Raw = stored === undefined ? field.Default : stored;
  switch (field.Type) {
    case 'boolean':
      return IsTrue(Raw);
    case 'number': {
      if (Raw === null || Raw === undefined || Raw === '') return null;
      const N = Number(Raw);
      return Number.isFinite(N) ? N : null;
    }
    case 'select': {
      const Options = FieldOptions(field);
      const Text = Raw == null ? '' : String(Raw);
      if (Options.some((Option) => Option.value === Text)) return Text;
      return field.Default == null ? (Options[0]?.value ?? '') : String(field.Default);
    }
    case 'list': {
      const List = Array.isArray(Raw) ? Raw : Raw == null || Raw === '' ? [] : [Raw];
      return List.map((Entry) => String(Entry == null ? '' : Entry)).filter(Boolean);
    }
    case 'names': {
      const List = Array.isArray(Raw) ? Raw : [];
      return Array.from({ length: CountOf(field.Count) }, (_, I) =>
        String(List[I] == null ? '' : List[I])
      );
    }
    case 'channels':
      return NormaliseChannels(field, Raw);
    default:
      return Raw == null || typeof Raw === 'object' ? '' : String(Raw);
  }
}

/**
 * Every field of a method, filled from what is stored.
 *
 * Keys the method does not declare are dropped, as the desk's form drops them
 * (it only collects the inputs it drew) and as the server would. Changing the
 * check type calls this with the old type's values, so a setting both types
 * share (a port, a timeout) carries over and the rest start at their defaults.
 */
export function FieldValues(method: MethodSchema | undefined, stored: unknown): SettingValues {
  const Source = stored && typeof stored === 'object' ? (stored as Record<string, unknown>) : {};
  const Out: SettingValues = {};
  for (const Field of method?.Settings || []) {
    if (!Field.Key) continue;
    Out[Field.Key] = FieldValue(Field, Source[Field.Key]);
  }
  return Out;
}

/**
 * A field's value as VisibleWhen compares it: booleans as "true"/"false",
 * lists comma-joined, and a field that is not there as "null" - the desk reads
 * values back out of its form and compares strings, so the phone does too.
 */
export function ComparableValue(value: unknown): string {
  if (value === undefined || value === null) return 'null';
  if (Array.isArray(value)) return value.map((Entry) => String(Entry)).join(',');
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return String(value);
}

/** Whether a field shows, given the other fields' current values. Every condition must hold. */
export function FieldVisible(field: SettingField, values: Record<string, unknown>): boolean {
  const Rule = field.VisibleWhen;
  const Conditions = Array.isArray(Rule) ? Rule : Rule ? [Rule] : [];
  return Conditions.every((Condition) => {
    if (!Condition || !Condition.Key) return true;
    const Actual = ComparableValue(values[Condition.Key]);
    if (Array.isArray(Condition.In)) {
      return Condition.In.some((Candidate) => String(Candidate) === Actual);
    }
    return String(Condition.Equals) === Actual;
  });
}

/** A method's fields split into the ones shown inline and the collapsed Advanced ones. */
export function SplitFields(method: MethodSchema | undefined): {
  basic: SettingField[];
  advanced: SettingField[];
} {
  const All = (method?.Settings || []).filter((Field) => !!Field.Key);
  return {
    basic: All.filter((Field) => !Field.Advanced),
    advanced: All.filter((Field) => !!Field.Advanced),
  };
}

/**
 * Add an entry to a 'list' field: trimmed, numbers checked for a number list,
 * duplicates ignored. Returns the new list, or an error to show under the box.
 */
export function AddListItem(
  field: SettingField,
  list: readonly string[],
  typed: string
): { list: string[]; error: string | null } {
  let Entry = typed.trim();
  if (!Entry) return { list: [...list], error: null };
  if (field.ItemType === 'number') {
    const N = Number(Entry);
    if (!Number.isFinite(N)) return { list: [...list], error: 'Enter a number.' };
    Entry = String(N);
  }
  if (list.includes(Entry)) return { list: [...list], error: null };
  return { list: [...list, Entry], error: null };
}

/**
 * A channels field as boxes to tick, grouped, each named from its group's
 * 'names' field (what the operator typed there, else the numbered default) so
 * the grid follows the names as they are typed.
 */
export function ChannelChoices(
  field: SettingField,
  values: Record<string, unknown>
): Array<{ label: string; items: Array<{ id: string; number: number; name: string }> }> {
  return (field.Groups || []).map((Group) => {
    const Names = Group.NamesKey ? values[Group.NamesKey] : undefined;
    const Typed = Array.isArray(Names) ? Names : [];
    return {
      label: Group.Label,
      items: Array.from({ length: CountOf(Group.Count) }, (_, I) => ({
        id: `${Group.Prefix}:${I + 1}`,
        number: I + 1,
        name: String(Typed[I] ?? '').trim() || NumberedDefault(Group.ItemDefault, I + 1),
      })),
    };
  });
}

/** Tick or untick one channel, keeping the server's order. */
export function ToggleChannel(
  field: SettingField,
  picked: readonly string[],
  id: string
): string[] {
  const Next = picked.includes(id) ? picked.filter((Entry) => Entry !== id) : [...picked, id];
  return NormaliseChannels(field, Next);
}

function IsEmpty(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (Array.isArray(value)) return value.length === 0;
  return String(value).trim() === '';
}

/** Labels of required fields that are showing and empty. Hidden fields are not in play. */
export function MissingRequired(method: MethodSchema | undefined, values: SettingValues): string[] {
  return (method?.Settings || [])
    .filter((Field) => Field.Required && FieldVisible(Field, values) && IsEmpty(values[Field.Key]))
    .map((Field) => Field.Label || Field.Key);
}

/**
 * The Settings object a check saves.
 *
 * Every declared field is sent, hidden ones included: the desk keeps a hidden
 * field's value so switching its toggle back on restores it, and so does the
 * phone. Numbers are clamped and an empty number falls back to the default, so
 * what the server stores is what the operator sees after saving.
 */
export function SettingsPayload(
  method: MethodSchema | undefined,
  values: Record<string, unknown>
): Record<string, unknown> {
  const Out: Record<string, unknown> = {};
  for (const Field of method?.Settings || []) {
    if (!Field.Key) continue;
    const Value = values[Field.Key];
    switch (Field.Type) {
      case 'boolean':
        Out[Field.Key] = IsTrue(Value);
        break;
      case 'number': {
        const N = Value === null || Value === undefined || Value === '' ? NaN : Number(Value);
        const Default = Number(Field.Default);
        Out[Field.Key] = Number.isFinite(N)
          ? Clamp(N, Field)
          : Number.isFinite(Default)
            ? Default
            : null;
        break;
      }
      case 'list':
      case 'names':
      case 'channels':
        Out[Field.Key] = FieldValue(Field, Array.isArray(Value) ? Value : []);
        break;
      default:
        Out[Field.Key] = Value == null ? '' : String(Value);
    }
  }
  return Out;
}

// --- Failure thresholds -------------------------------------------------------

export const MAX_FAILURE_THRESHOLD = 10;

export function FailureThresholdLabel(count: number): string {
  return count <= 1 ? 'First failure' : `${count} failures in a row`;
}

/**
 * The picker for a failure threshold: "Default (…)" first, which stores null
 * and inherits (check → monitor → server), then 1–10. The phone cannot read
 * the server-wide default, so the inherited label names it only when known.
 * The picker's values are numbers, with 0 standing in for "inherit".
 */
export function FailureThresholdOptions(
  inheritLabel: string,
  inherited: number | null
): Array<{ value: number; label: string }> {
  const Options = [
    {
      value: 0,
      label:
        inherited == null ? inheritLabel : `${inheritLabel} (${FailureThresholdLabel(inherited)})`,
    },
  ];
  for (let N = 1; N <= MAX_FAILURE_THRESHOLD; N++) {
    Options.push({ value: N, label: FailureThresholdLabel(N) });
  }
  return Options;
}

/** A threshold picker value back to what is stored: 0 (inherit) is null. */
export function ThresholdFromPicker(value: number): number | null {
  if (!Number.isInteger(value) || value < 1) return null;
  return Math.min(MAX_FAILURE_THRESHOLD, value);
}

/**
 * What "Default" resolves to in a failure threshold picker, for its label.
 *
 * At the monitor level that is the server-wide setting, which the phone cannot
 * read - but a check that inherits all the way reports it as its effective
 * threshold. At the check level it is the monitor's own threshold, or that
 * server-wide value when the monitor sets none. Null when it cannot be known.
 */
export function InheritedThreshold(
  target: {
    FailureThreshold: number | null;
    Checks: Array<{ FailureThreshold: number | null; EffectiveFailureThreshold: number }>;
  } | null,
  level: 'monitor' | 'check'
): number | null {
  if (!target) return null;
  if (level === 'check' && target.FailureThreshold != null) return target.FailureThreshold;
  if (target.FailureThreshold != null) return null;
  const Inheriting = target.Checks.find((Check) => Check.FailureThreshold == null);
  return Inheriting ? Inheriting.EffectiveFailureThreshold : null;
}

// --- Checks ---------------------------------------------------------------------

/** One check as the editor holds it. */
export interface CheckDraft {
  /** Absent for a check not saved yet. */
  CheckID?: number | null;
  Name: string;
  Address: string;
  Method: string;
  DegradedThresholdMs: number;
  FailureThreshold: number | null;
  Settings: Record<string, unknown>;
}

/** What a check in GetMonitoringTarget carries that a draft needs. */
export interface StoredCheck {
  CheckID: number;
  Name?: string | null;
  Address?: string | null;
  Method?: string | null;
  DegradedThresholdMs?: number | null;
  FailureThreshold?: number | null;
  Settings?: Record<string, unknown> | null;
}

/**
 * A stored check as a draft, its Settings exactly as stored.
 *
 * GetMonitoringTarget hands the phone a check's Sensitive settings (passwords,
 * passcodes) unredacted, and every save must send them back unchanged - the
 * update replaces checks whole, so a setting left out is a setting wiped.
 */
export function DraftFromCheck(check: StoredCheck): CheckDraft {
  return {
    CheckID: check.CheckID,
    Name: check.Name || '',
    Address: check.Address || '',
    Method: check.Method || DEFAULT_METHOD,
    DegradedThresholdMs: Math.max(0, Number(check.DegradedThresholdMs) || 0),
    FailureThreshold: check.FailureThreshold ?? null,
    Settings: { ...(check.Settings || {}) },
  };
}

/** A new check of a type: no name or address yet, every setting at its default. */
export function NewCheckDraft(method: MethodSchema | undefined): CheckDraft {
  return {
    Name: '',
    Address: '',
    Method: method?.ID || DEFAULT_METHOD,
    DegradedThresholdMs: 0,
    FailureThreshold: null,
    Settings: FieldValues(method, {}),
  };
}

/** The check type to start a new check with: ping when the server has it. */
export function DefaultMethodOf<M extends Pick<MethodSchema, 'ID'>>(
  methods: readonly M[]
): M | undefined {
  return methods.find((Method) => Method.ID === DEFAULT_METHOD) || methods[0];
}

/** Why a check cannot be saved yet, or null when it can. */
export function ValidateCheck(draft: CheckDraft, method: MethodSchema | undefined): string | null {
  if (!draft.Method) return 'Choose a check type.';
  if (draft.Name.trim().length > 64) return 'The name can be at most 64 characters.';
  if (UsesAddress(method)) {
    const Address = draft.Address.trim();
    if (!Address) return 'Enter an address for this check.';
    if (Address.length > 253) return 'The address can be at most 253 characters.';
  }
  const Threshold = Number(draft.DegradedThresholdMs);
  if (!Number.isFinite(Threshold) || Threshold < 0 || Threshold > 600_000) {
    return 'The degraded threshold must be between 0 and 600000 ms.';
  }
  const Missing = MissingRequired(method, FieldValues(method, draft.Settings));
  if (Missing.length) return `Fill in ${Missing.join(', ')}.`;
  return null;
}

export interface CheckPayload {
  CheckID?: number;
  Name: string;
  Address: string;
  Method: string;
  DegradedThresholdMs: number;
  FailureThreshold: number | null;
  Settings: Record<string, unknown>;
}

/**
 * A check as UpdateMonitoringTarget wants it: every field, always.
 *
 * The server treats a field left out of a check as reset, so nothing is ever
 * omitted. When `method` is given (the check being edited) its settings are
 * rebuilt from the schema; without it (every other check on the monitor) they
 * go back exactly as stored.
 */
export function CheckToPayload(draft: CheckDraft, method?: MethodSchema): CheckPayload {
  const Out: CheckPayload = {
    Name: draft.Name.trim(),
    Address: draft.Address.trim(),
    Method: draft.Method,
    DegradedThresholdMs: Math.max(0, Math.round(Number(draft.DegradedThresholdMs) || 0)),
    FailureThreshold: draft.FailureThreshold ?? null,
    Settings: method
      ? SettingsPayload(method, FieldValues(method, draft.Settings))
      : { ...draft.Settings },
  };
  if (draft.CheckID != null) Out.CheckID = draft.CheckID;
  return Out;
}

/**
 * The complete Checks list for one change to one check.
 *
 * `stored` must be a FRESH GetMonitoringTarget read, taken just before saving:
 * the list replaces the monitor's checks whole, so a check someone added at
 * the desk since this screen loaded would otherwise be deleted by it. The
 * edited check replaces its stored copy (or is appended when new); `remove`
 * drops one instead.
 */
export function ChecksForSave(
  stored: readonly StoredCheck[],
  change: { edit: CheckDraft; method?: MethodSchema } | { remove: number }
): CheckPayload[] {
  const Out: CheckPayload[] = [];
  let Placed = false;
  for (const Check of stored) {
    if ('remove' in change) {
      if (Check.CheckID !== change.remove) Out.push(CheckToPayload(DraftFromCheck(Check)));
      continue;
    }
    if (change.edit.CheckID != null && Check.CheckID === change.edit.CheckID) {
      Out.push(CheckToPayload(change.edit, change.method));
      Placed = true;
    } else {
      Out.push(CheckToPayload(DraftFromCheck(Check)));
    }
  }
  if ('edit' in change && !Placed) {
    // A new check, or one that was deleted at the desk while it was being
    // edited. Saving it again as new is better than losing the operator's work.
    const { CheckID: _Gone, ...Fresh } = change.edit;
    Out.push(CheckToPayload(Fresh, change.method));
  }
  return Out;
}

// --- Monitors -------------------------------------------------------------------

export const MIN_INTERVAL_MS = 3_000;
export const MAX_INTERVAL_MS = 300_000;

export interface TargetDraft {
  Nickname: string;
  /** Milliseconds. */
  Interval: number;
  GroupID: number | null;
  FailureThreshold: number | null;
  Slug: string;
}

/** Why a monitor's settings cannot be saved yet, or null when they can. */
export function ValidateTarget(draft: TargetDraft): string | null {
  const Name = draft.Nickname.trim();
  if (!Name) return 'Enter a name.';
  if (Name.length > 64) return 'The name can be at most 64 characters.';
  const Interval = Number(draft.Interval);
  if (!Number.isFinite(Interval) || Interval < MIN_INTERVAL_MS || Interval > MAX_INTERVAL_MS) {
    return 'The check interval must be between 3 and 300 seconds.';
  }
  return null;
}

/**
 * The monitor-level fields of a save. Checks are deliberately absent: an
 * update without them leaves the checks alone, which is the only safe way to
 * rename a monitor from a phone that might be holding an old copy of them.
 * The slug is sent only when it was changed, as on the desk.
 */
export function TargetPayload(
  draft: TargetDraft,
  originalSlug: string | null
): Record<string, unknown> {
  const Out: Record<string, unknown> = {
    Nickname: draft.Nickname.trim(),
    Interval: Math.round(
      Math.min(MAX_INTERVAL_MS, Math.max(MIN_INTERVAL_MS, Number(draft.Interval) || 30_000))
    ),
    GroupID: draft.GroupID ?? null,
    FailureThreshold: draft.FailureThreshold ?? null,
  };
  const Slug = draft.Slug.trim();
  if (Slug && Slug !== (originalSlug || '')) Out.Slug = Slug;
  return Out;
}
