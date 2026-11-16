// Alert rules: the draft an editor holds, the payload it sends, and the words
// the list shows.
//
// The server is the authority. Its catalogs drive everything here:
//   GetAlertTriggers    → [{ID, Name, Summary, Category}]   what a rule can fire on
//   GetAlertActionTypes → [{ID, Name, Description, Settings: [field]}]
//                         what a rule can do, each with a settings schema
// so a trigger or action type added on the server shows up in the editor with
// no app change. A setting field type this file does not know falls back to a
// text box (or a number/switch when the stored value already is one), and
// settings, trigger config keys and action titles the app does not show are
// carried through untouched.
//
// Two of the desk's habits are deliberately NOT copied: it always saves
// Enabled:true and TriggerConfig:{}, so opening a disabled rule and saving it
// re-enables it and wipes its config. Here the draft holds both, and a save
// sends exactly what the draft holds.
//
// TriggerConfig is not described by any catalog. The evaluator reads two keys,
// so those two get controls (see TRIGGER_CONFIG); any other key is kept as is.
//
// Pure (no React, no session) so the round trip
//   stored rule -> draft -> payload
// is pinned by node tests: if it is not stable, merely opening a rule and
// pressing Save would quietly change what it does.

import type { Scope, ScopeInput } from './scope-model';

// --- Shapes ----------------------------------------------------------------------

export interface AlertTrigger {
  ID: string;
  Name: string;
  /** A verb phrase after the subject: "is offline". */
  Summary: string;
  Category: string;
}

export interface AlertSettingOption {
  Value: string | number;
  Label: string;
}

/** One field of an action type's settings schema, as GetAlertActionTypes sends it. */
export interface AlertSettingField {
  Key: string;
  Label: string;
  /** string | number | select | boolean, or something newer. */
  Type: string;
  Default?: unknown;
  Min?: number;
  Max?: number;
  Options: AlertSettingOption[];
  /** Where a select's options come from instead of Options: 'audio-assets'. */
  Source?: string;
  /** 'sound' | 'audio-asset': the field's value can be auditioned. */
  Preview?: string;
  /** Carried in the settings but never shown (a custom sound's label). */
  Hidden?: boolean;
}

export interface AlertActionType {
  ID: string;
  Name: string;
  Description: string;
  Settings: AlertSettingField[];
}

export interface AlertAction {
  Type: string;
  /** Stored by the server; the desk never sets it. Kept, never invented. */
  Title?: string;
  Settings: Record<string, unknown>;
}

/** An entry from Audio:GetAll. */
export interface AudioAsset {
  ID: string;
  Label: string;
  Missing: boolean;
}

/** A rule as the server lists it (structurally the SDK's AlertRuleView). */
export interface AlertRuleLike {
  RuleID: number;
  Title?: unknown;
  Enabled?: unknown;
  TriggerTypes?: unknown;
  TriggerConfig?: unknown;
  Actions?: unknown;
  Scope?: ScopeInput;
}

/** What the editor holds. */
export interface AlertRuleDraft {
  Title: string;
  Enabled: boolean;
  Scope: Scope;
  TriggerTypes: string[];
  TriggerConfig: Record<string, unknown>;
  Actions: AlertAction[];
}

/** CreateAlertRule's payload; UpdateAlertRule takes the same, every key present. */
export interface AlertRulePayload {
  Title: string;
  Enabled: boolean;
  Scope: Scope;
  TriggerTypes: string[];
  TriggerConfig: Record<string, unknown>;
  Actions: AlertAction[];
}

export const TITLE_MIN = 2;
export const TITLE_MAX = 120;

// --- Parsing the catalogs ---------------------------------------------------------

function IsRecord(Value: unknown): Value is Record<string, unknown> {
  return !!Value && typeof Value === 'object' && !Array.isArray(Value);
}

function Text(Value: unknown, Fallback = ''): string {
  return Value == null ? Fallback : String(Value);
}

/** GetAlertTriggers' answer, defensively. Order is kept: it arrives grouped by category. */
export function ParseTriggers(Raw: unknown): AlertTrigger[] {
  const Out: AlertTrigger[] = [];
  for (const Entry of Array.isArray(Raw) ? Raw : []) {
    if (!IsRecord(Entry)) continue;
    const ID = Text(Entry.ID).trim().toUpperCase();
    if (!ID || Out.some((T) => T.ID === ID)) continue;
    Out.push({
      ID,
      Name: Text(Entry.Name, ID),
      Summary: Text(Entry.Summary, `fires ${Text(Entry.Name, ID)}`),
      Category: Text(Entry.Category, 'Other') || 'Other',
    });
  }
  return Out;
}

function ParseOptions(Raw: unknown): AlertSettingOption[] {
  const Out: AlertSettingOption[] = [];
  for (const Entry of Array.isArray(Raw) ? Raw : []) {
    if (IsRecord(Entry)) {
      const Value = typeof Entry.Value === 'number' ? Entry.Value : Text(Entry.Value);
      Out.push({ Value, Label: Text(Entry.Label ?? Entry.Value) });
    } else if (typeof Entry === 'string' || typeof Entry === 'number') {
      Out.push({ Value: Entry, Label: String(Entry) });
    }
  }
  return Out;
}

/** GetAlertActionTypes' answer, defensively. */
export function ParseActionTypes(Raw: unknown): AlertActionType[] {
  const Out: AlertActionType[] = [];
  for (const Entry of Array.isArray(Raw) ? Raw : []) {
    if (!IsRecord(Entry)) continue;
    const ID = Text(Entry.ID).trim();
    if (!ID || Out.some((A) => A.ID === ID)) continue;
    const Settings: AlertSettingField[] = [];
    for (const Field of Array.isArray(Entry.Settings) ? Entry.Settings : []) {
      if (!IsRecord(Field)) continue;
      const Key = Text(Field.Key).trim();
      if (!Key) continue;
      Settings.push({
        Key,
        Label: Text(Field.Label, Key) || Key,
        Type: Text(Field.Type, 'string') || 'string',
        Default: Field.Default,
        Min: typeof Field.Min === 'number' ? Field.Min : undefined,
        Max: typeof Field.Max === 'number' ? Field.Max : undefined,
        Options: ParseOptions(Field.Options),
        Source: Field.Source == null ? undefined : Text(Field.Source),
        Preview: Field.Preview == null ? undefined : Text(Field.Preview),
        Hidden: !!Field.Hidden,
      });
    }
    Out.push({
      ID,
      Name: Text(Entry.Name, ID) || ID,
      Description: Text(Entry.Description),
      Settings,
    });
  }
  return Out;
}

/** Audio:GetAll's answer, defensively. */
export function ParseAudioAssets(Raw: unknown): AudioAsset[] {
  const Out: AudioAsset[] = [];
  for (const Entry of Array.isArray(Raw) ? Raw : []) {
    if (!IsRecord(Entry) || Entry.ID == null) continue;
    Out.push({
      ID: String(Entry.ID),
      Label: Text(Entry.Label, String(Entry.ID)),
      Missing: !!Entry.Missing,
    });
  }
  return Out;
}

// --- Rule <-> draft <-> payload ------------------------------------------------------

function PositiveInts(Raw: unknown, AllowZero: boolean): number[] {
  const Out: number[] = [];
  for (const Value of Array.isArray(Raw) ? Raw : []) {
    const N = Number(Value);
    if (!Number.isInteger(N) || N < (AllowZero ? 0 : 1)) continue;
    if (!Out.includes(N)) Out.push(N);
  }
  return Out;
}

/**
 * scope-model's NormalizeScope, repeated: the node test build emits ES modules
 * that cannot import a sibling at runtime, so lib modules share types only. The
 * test pins the two to the same answers.
 */
export function NormalizeRuleScope(Input: ScopeInput): Scope {
  if (!Input || typeof Input !== 'object')
    return { Workspace: false, Groups: [], Clients: [], Tags: [] };
  const Clients: string[] = [];
  for (const Value of Array.isArray(Input.Clients) ? Input.Clients : []) {
    const Entry = String(Value ?? '').trim();
    if (Entry && !Clients.includes(Entry)) Clients.push(Entry);
  }
  return {
    Workspace: !!Input.Workspace,
    Groups: PositiveInts(Input.Groups, true),
    Clients,
    Tags: PositiveInts(Input.Tags, false),
  };
}

function SameScope(A: Scope, B: Scope): boolean {
  const Same = <T>(P: T[], Q: T[]) => P.length === Q.length && P.every((V) => Q.includes(V));
  return (
    A.Workspace === B.Workspace &&
    Same(A.Groups, B.Groups) &&
    Same(A.Clients, B.Clients) &&
    Same(A.Tags, B.Tags)
  );
}

function CloneValue<T>(Value: T): T {
  return Value === undefined ? Value : (JSON.parse(JSON.stringify(Value)) as T);
}

function ParseActions(Raw: unknown): AlertAction[] {
  const Out: AlertAction[] = [];
  for (const Entry of Array.isArray(Raw) ? Raw : []) {
    if (!IsRecord(Entry)) continue;
    const Action: AlertAction = {
      Type: Text(Entry.Type),
      Settings: IsRecord(Entry.Settings) ? CloneValue(Entry.Settings) : {},
    };
    if (typeof Entry.Title === 'string' && Entry.Title.trim()) Action.Title = Entry.Title;
    Out.push(Action);
  }
  return Out;
}

/**
 * Trigger IDs, upper-cased and deduplicated. With a catalog, IDs it does not
 * offer are dropped: the server refuses to save an unknown trigger, so a rule
 * naming one that has since been removed could never be saved otherwise.
 */
export function NormalizeTriggerTypes(Raw: unknown, Catalog?: readonly AlertTrigger[]): string[] {
  const List = Array.isArray(Raw) ? Raw : Raw == null ? [] : [Raw];
  const Known = Catalog && Catalog.length ? new Set(Catalog.map((T) => T.ID)) : null;
  const Out: string[] = [];
  for (const Value of List) {
    const ID = Text(Value).trim().toUpperCase();
    if (!ID || Out.includes(ID)) continue;
    if (Known && !Known.has(ID)) continue;
    Out.push(ID);
  }
  return Out;
}

/** A stored rule as an editable draft. */
export function DraftOfRule(
  Rule: AlertRuleLike,
  Catalog?: readonly AlertTrigger[]
): AlertRuleDraft {
  return {
    Title: Text(Rule.Title),
    // A rule only ever arrives with a real boolean; absent is the server's default.
    Enabled: Rule.Enabled === undefined ? true : !!Rule.Enabled,
    Scope: NormalizeRuleScope(Rule.Scope),
    TriggerTypes: NormalizeTriggerTypes(Rule.TriggerTypes, Catalog),
    TriggerConfig: IsRecord(Rule.TriggerConfig) ? CloneValue(Rule.TriggerConfig) : {},
    Actions: ParseActions(Rule.Actions),
  };
}

/**
 * A brand-new rule, as the desk starts one: the catalog's first trigger, no
 * actions, nothing in scope. Enabled, since a rule is made to be used.
 */
export function NewRuleDraft(Catalog: readonly AlertTrigger[]): AlertRuleDraft {
  return {
    Title: '',
    Enabled: true,
    Scope: NormalizeRuleScope(null),
    TriggerTypes: Catalog[0] ? [Catalog[0].ID] : [],
    TriggerConfig: {},
    Actions: [],
  };
}

/** What a save sends: every key, exactly as the draft holds it. */
export function RulePayload(Draft: AlertRuleDraft): AlertRulePayload {
  return {
    Title: Draft.Title.trim(),
    Enabled: Draft.Enabled,
    Scope: NormalizeRuleScope(Draft.Scope),
    TriggerTypes: NormalizeTriggerTypes(Draft.TriggerTypes),
    TriggerConfig: CloneValue(Draft.TriggerConfig),
    Actions: Draft.Actions.map((Action) => {
      const Out: AlertAction = { Type: Action.Type, Settings: CloneValue(Action.Settings) };
      // The server refuses an empty Title, so a blank one is left out rather than sent.
      if (Action.Title && Action.Title.trim()) Out.Title = Action.Title.trim();
      return Out;
    }),
  };
}

/** JSON with object keys sorted, so equality ignores key order. */
function Stable(Value: unknown): string {
  if (Array.isArray(Value)) return `[${Value.map(Stable).join(',')}]`;
  if (IsRecord(Value)) {
    return `{${Object.keys(Value)
      .filter((Key) => Value[Key] !== undefined)
      .sort()
      .map((Key) => `${JSON.stringify(Key)}:${Stable(Value[Key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(Value ?? null);
}

/** Whether two drafts would save the same rule. */
export function DraftsEqual(A: AlertRuleDraft, B: AlertRuleDraft): boolean {
  const X = RulePayload(A);
  const Y = RulePayload(B);
  return (
    X.Title === Y.Title &&
    X.Enabled === Y.Enabled &&
    SameScope(X.Scope, Y.Scope) &&
    Stable([...X.TriggerTypes].sort()) === Stable([...Y.TriggerTypes].sort()) &&
    Stable(X.TriggerConfig) === Stable(Y.TriggerConfig) &&
    Stable(X.Actions) === Stable(Y.Actions)
  );
}

/**
 * Why the draft cannot be saved yet, in the order the form reads. Title and
 * triggers are the server's own rules; "at least one action" is the desk's,
 * since a rule that does nothing is a rule nobody notices failing.
 */
export function DraftProblems(Draft: AlertRuleDraft): string[] {
  const Out: string[] = [];
  const Title = Draft.Title.trim();
  if (Title.length < TITLE_MIN) Out.push('Give the rule a name (at least 2 characters).');
  else if (Title.length > TITLE_MAX) Out.push(`The name is too long (at most ${TITLE_MAX}).`);
  if (!NormalizeTriggerTypes(Draft.TriggerTypes).length) Out.push('Choose at least one trigger.');
  if (!Draft.Actions.length) Out.push('Add at least one action.');
  if (Draft.Actions.some((Action) => Action.Type.trim().length < 2)) {
    Out.push('Every action needs a type.');
  }
  return Out;
}

// --- Action settings ----------------------------------------------------------------

export function ActionTypeByID(
  Types: readonly AlertActionType[],
  ID: string
): AlertActionType | undefined {
  return Types.find((Type) => Type.ID === ID);
}

/** How a settings field is drawn. Unknown field types fall back by the value they hold. */
export type SettingControl = 'text' | 'number' | 'switch' | 'select' | 'hidden';

export function SettingControlFor(Field: AlertSettingField, Value?: unknown): SettingControl {
  if (Field.Hidden) return 'hidden';
  switch (Field.Type) {
    case 'string':
      return 'text';
    case 'number':
      return 'number';
    case 'boolean':
      return 'switch';
    case 'select':
      return 'select';
  }
  const Sample = Value === undefined ? Field.Default : Value;
  if (typeof Sample === 'number') return 'number';
  if (typeof Sample === 'boolean') return 'switch';
  if (Field.Options.length) return 'select';
  return 'text';
}

/** A field's starting value: its Default, or the empty value of its kind. */
export function SettingDefault(Field: AlertSettingField): unknown {
  if (Field.Default !== undefined) return CloneValue(Field.Default);
  const Control = SettingControlFor(Field);
  if (Control === 'switch') return false;
  if (Control === 'number') return Field.Min ?? 0;
  if (Control === 'select' && Field.Options[0]) return Field.Options[0].Value;
  return '';
}

/**
 * Settings for an action of this type: every schema field present (stored value
 * or default), plus any stored key the schema does not mention, kept as is.
 */
export function SettingsForType(
  Type: AlertActionType | undefined,
  Existing: Record<string, unknown> = {}
): Record<string, unknown> {
  const Out: Record<string, unknown> = CloneValue(Existing) || {};
  for (const Field of Type?.Settings || []) {
    if (!Object.prototype.hasOwnProperty.call(Out, Field.Key))
      Out[Field.Key] = SettingDefault(Field);
  }
  return Out;
}

/** A new action of the given type, with its defaults. */
export function NewAction(Type: AlertActionType | undefined): AlertAction {
  return { Type: Type?.ID || '', Settings: SettingsForType(Type) };
}

/**
 * The action switched to another type. Settings start from the new type's
 * defaults: the old type's keys mean nothing to the new one (a webhook URL is
 * not an OSC address). The title, if any, stays.
 */
export function SwitchActionType(
  Action: AlertAction,
  Type: AlertActionType | undefined
): AlertAction {
  if (Type && Type.ID === Action.Type) return Action;
  const Next: AlertAction = { Type: Type?.ID || '', Settings: SettingsForType(Type) };
  if (Action.Title) Next.Title = Action.Title;
  return Next;
}

/** A typed value for a field from what a control produced. */
export function CoerceSetting(Field: AlertSettingField, Raw: unknown): unknown {
  const Control = SettingControlFor(Field, Raw);
  if (Control === 'switch') return !!Raw;
  if (Control === 'number') {
    const N = typeof Raw === 'number' ? Raw : Number(Raw);
    return Number.isFinite(N) ? N : (SettingDefault(Field) as number);
  }
  if (Control === 'select') {
    // Keep the option's own type: a numeric option stays a number.
    const Match = Field.Options.find((Option) => String(Option.Value) === String(Raw));
    return Match ? Match.Value : Raw == null ? '' : String(Raw);
  }
  return Raw == null ? '' : String(Raw);
}

/**
 * Set one setting. Picking an audio asset also records its label in a hidden
 * AssetLabel field when the schema has one, as the desk does, so a friendly name
 * survives if the asset is later deleted.
 */
export function WithSetting(
  Action: AlertAction,
  Type: AlertActionType | undefined,
  Key: string,
  Raw: unknown,
  Assets: readonly AudioAsset[] = []
): AlertAction {
  const Field = Type?.Settings.find((Entry) => Entry.Key === Key);
  const Value = Field ? CoerceSetting(Field, Raw) : Raw;
  const Settings = { ...Action.Settings, [Key]: Value };
  if (
    Field?.Source === 'audio-assets' &&
    Type?.Settings.some((Entry) => Entry.Key === 'AssetLabel')
  ) {
    const Asset = Assets.find((Entry) => Entry.ID === String(Value));
    if (Asset) Settings.AssetLabel = Asset.Label;
  }
  return { ...Action, Settings };
}

/**
 * A select field's choices as strings. An audio-asset field lists the server's
 * assets; a stored value no longer offered is kept as a "(missing)" choice so
 * opening the rule does not silently change it.
 */
export function SelectChoices(
  Field: AlertSettingField,
  Value: unknown,
  Assets: readonly AudioAsset[],
  Settings: Record<string, unknown> = {}
): { value: string; label: string }[] {
  const Choices =
    Field.Source === 'audio-assets'
      ? Assets.map((Asset) => ({
          value: Asset.ID,
          label: Asset.Missing ? `${Asset.Label} (missing)` : Asset.Label,
        }))
      : Field.Options.map((Option) => ({ value: String(Option.Value), label: Option.Label }));
  const Current = Value == null ? '' : String(Value);
  if (Current && !Choices.some((Choice) => Choice.value === Current)) {
    const Label =
      Field.Source === 'audio-assets' &&
      typeof Settings.AssetLabel === 'string' &&
      Settings.AssetLabel
        ? Settings.AssetLabel
        : Current;
    Choices.unshift({ value: Current, label: `${Label} (missing)` });
  }
  return Choices;
}

/** A play-custom-audio action whose asset is gone (the desk's yellow warning). */
export function IsAudioActionMissing(Action: AlertAction, Assets: readonly AudioAsset[]): boolean {
  if (Action.Type !== 'play-custom-audio') return false;
  const ID = Action.Settings.AssetID == null ? '' : String(Action.Settings.AssetID);
  if (!ID) return true;
  const Asset = Assets.find((Entry) => Entry.ID === ID);
  return !Asset || Asset.Missing;
}

// --- Trigger config -------------------------------------------------------------------

/** The CLIENT_DEGRADED source filter: which kind of entity's degradation counts. */
export type DegradedSource = 'any' | 'client' | 'monitor';

export const DEGRADED_SOURCE_OPTIONS: readonly {
  value: DegradedSource;
  label: string;
  detail: string;
}[] = [
  { value: 'any', label: 'Clients and monitors', detail: 'Anything that degrades.' },
  { value: 'client', label: 'Clients only', detail: 'ShowTrak clients reporting a problem.' },
  { value: 'monitor', label: 'Monitors only', detail: 'Monitors and their checks.' },
];

/** The trigger config keys the server reads, and the trigger that reads each. */
export const TRIGGER_CONFIG = {
  Source: 'CLIENT_DEGRADED',
  Metrics: 'FREEKIOSK_METRIC_ALARM',
} as const;

export function ConfigSource(Config: Record<string, unknown>): DegradedSource {
  const Value = String(Config.Source ?? 'any').toLowerCase();
  return Value === 'client' || Value === 'monitor' ? Value : 'any';
}

/** Set the source filter. "any" is the server's default, so it is stored as no key. */
export function WithConfigSource(
  Config: Record<string, unknown>,
  Source: DegradedSource
): Record<string, unknown> {
  const Next = { ...Config };
  if (Source === 'any') delete Next.Source;
  else Next.Source = Source;
  return Next;
}

export function ConfigMetrics(Config: Record<string, unknown>): string[] {
  return Array.isArray(Config.Metrics) ? Config.Metrics.map(String) : [];
}

/** Set the metric filter. Empty means "any metric", stored as no key. */
export function WithConfigMetrics(
  Config: Record<string, unknown>,
  Metrics: readonly string[]
): Record<string, unknown> {
  const Next = { ...Config };
  const Clean = Array.from(new Set(Metrics.map(String).filter(Boolean)));
  if (!Clean.length) delete Next.Metrics;
  else Next.Metrics = Clean;
  return Next;
}

/** Config keys this app has no control for. They are kept on save. */
export function UnknownConfigKeys(Config: Record<string, unknown>): string[] {
  return Object.keys(Config).filter((Key) => !(Key in TRIGGER_CONFIG));
}

// --- Words ------------------------------------------------------------------------------

/** The catalog grouped by category, in first-appearance order. */
export function GroupTriggers(
  Catalog: readonly AlertTrigger[]
): { Category: string; Triggers: AlertTrigger[] }[] {
  const Out: { Category: string; Triggers: AlertTrigger[] }[] = [];
  for (const Trigger of Catalog) {
    let Group = Out.find((Entry) => Entry.Category === Trigger.Category);
    if (!Group) {
      Group = { Category: Trigger.Category, Triggers: [] };
      Out.push(Group);
    }
    Group.Triggers.push(Trigger);
  }
  return Out;
}

export function NaturalJoin(Items: readonly string[], Word = 'and'): string {
  if (!Items.length) return '';
  if (Items.length === 1) return Items[0]!;
  if (Items.length === 2) return `${Items[0]} ${Word} ${Items[1]}`;
  return `${Items.slice(0, -1).join(', ')}, ${Word} ${Items[Items.length - 1]}`;
}

/** "Client Offline", "Client Offline +2", or "No triggers". */
export function TriggerNames(
  TriggerTypes: readonly string[],
  Catalog: readonly AlertTrigger[]
): string {
  const Names = NormalizeTriggerTypes(TriggerTypes).map(
    (ID) => Catalog.find((T) => T.ID === ID)?.Name || ID
  );
  if (!Names.length) return 'No triggers';
  return Names.length === 1 ? Names[0]! : `${Names[0]} +${Names.length - 1}`;
}

/** The desk's phrase for N actions of one type. */
export function ActionPhrase(Type: string, Count: number, Name?: string): string {
  const Many = Count > 1;
  switch (Type) {
    case 'osc-trigger':
      return Many ? `send ${Count} OSC messages` : 'send an OSC message';
    case 'discord-webhook':
      return Many ? `send ${Count} messages on Discord` : 'send a message on Discord';
    case 'slack-webhook':
      return Many ? `send ${Count} messages on Slack` : 'send a message on Slack';
    case 'teams-webhook':
      return Many ? `send ${Count} messages on Teams` : 'send a message on Teams';
    case 'telegram-bot':
      return Many ? `send ${Count} messages on Telegram` : 'send a message on Telegram';
    case 'http-api':
      return Many ? `send ${Count} HTTP requests` : 'send an HTTP request';
    case 'play-sound':
      return Many ? `play ${Count} alert sounds` : 'play an alert sound';
    case 'play-custom-audio':
      return Many ? `play ${Count} custom audio assets` : 'play a custom audio asset';
    case 'showtrak-alert':
      return Many ? `create ${Count} ShowTrak alerts` : 'create a ShowTrak alert';
  }
  const Label = Name || Type || 'an action';
  return Many ? `run ${Count} ${Label} actions` : `run ${Label}`;
}

/**
 * The desk's one-sentence summary: "When FOH +2 is offline or is degraded, play
 * an alert sound." `Subject` is the scope's summary, worded by the caller.
 */
export function RuleSentence(
  Rule: { TriggerTypes?: unknown; Actions?: unknown },
  Subject: string,
  Catalog: readonly AlertTrigger[],
  Types: readonly AlertActionType[]
): string {
  const Phrases = NormalizeTriggerTypes(Rule.TriggerTypes).map(
    (ID) => Catalog.find((T) => T.ID === ID)?.Summary || ID.toLowerCase().replace(/_/g, ' ')
  );
  const Counts = new Map<string, number>();
  for (const Action of ParseActions(Rule.Actions)) {
    Counts.set(Action.Type, (Counts.get(Action.Type) || 0) + 1);
  }
  const Actions = Array.from(Counts.entries()).map(([Type, Count]) =>
    ActionPhrase(Type, Count, ActionTypeByID(Types, Type)?.Name)
  );
  const When = Phrases.length ? NaturalJoin(Phrases, 'or') : 'fires a trigger';
  const Then = Actions.length ? NaturalJoin(Actions) : 'take no actions';
  return `When ${Subject} ${When}, ${Then}.`;
}
