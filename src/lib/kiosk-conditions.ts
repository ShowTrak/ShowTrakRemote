// What a FreeKiosk terminal alarms on, as its reading tabs edit it.
//
// The phone's copy of the desk's rules (ShowTrakServer's
// src/UI/js/app/lib/freekiosk-monitoring.ts). A section (Content, Screen,
// Battery…) is switched on with `G_<Section>_On`; each reading that can alarm
// has a tick (`A_<Key>_On`), an operator (`A_<Key>_Op`) when it has more than
// one, and one or two values (`A_<Key>_V`, `A_<Key>_V2`). The catalogue's
// AlarmFields describe those keys - their type, default, choices and range -
// so the inputs are built from them rather than guessed, and the values saved
// are the types the server's alarm engine reads: booleans for the switches,
// numbers for numeric thresholds, strings for everything off a picker or box.

import type { FreeKioskMetricCatalog, FreeKioskMetricView } from '@showtrak/server-sdk';

import type { SettingField } from './monitor-fields';

type Settings = Record<string, unknown>;

// A copy of monitor-fields' FieldOptions: the test build runs these modules
// unbundled, where only type imports may cross between them.
function FieldOptions(field: SettingField): Array<{ value: string; label: string }> {
  return (field.Options || []).map((Option) =>
    typeof Option === 'object' && Option !== null
      ? { value: String(Option.value), label: String(Option.label ?? Option.value) }
      : { value: String(Option), label: String(Option) }
  );
}

// Mirrors EDGE_OPERATORS / RANGE_OPERATORS in the server's FreeKiosk metrics.
export const EDGE_OPERATORS = ['changes', 'decreases'];
export const RANGE_OPERATORS = ['outside', 'inside'];

// Each stored (breach) operator worded as the expectation it breaks, read
// after "Expected". Used only when the catalogue's operator field has no labels.
export const OPERATOR_LABELS: Record<string, string> = {
  below: 'At least',
  above: 'At most',
  outside: 'Between',
  inside: 'Not between',
  is: 'Is not',
  isNot: 'Is',
  contains: 'Does not contain',
  notContains: 'Contains',
  changes: 'Stays the same',
  decreases: 'Never goes backwards',
};

export function GroupKey(section: string): string {
  return `G_${section}_On`;
}

export function AlarmKeys(metricKey: string) {
  return {
    On: `A_${metricKey}_On`,
    Op: `A_${metricKey}_Op`,
    V: `A_${metricKey}_V`,
    V2: `A_${metricKey}_V2`,
  };
}

/** The catalogue's alarm field schema, by settings key. Older servers send none. */
export function AlarmFieldsOf(catalog: FreeKioskMetricCatalog | null): Map<string, SettingField> {
  const Fields = (catalog?.AlarmFields as SettingField[] | undefined) || [];
  return new Map(Fields.map((Field) => [Field.Key, Field]));
}

function Text(value: unknown): string {
  if (value === undefined || value === null || typeof value === 'object') return '';
  return String(value);
}

/** The operator a row is armed with: the stored one if valid, else its default. */
export function ResolveOperator(
  metric: Pick<FreeKioskMetricView, 'Operators' | 'DefaultOperator'>,
  opField: SettingField | undefined,
  stored: unknown
): string {
  const Ops = metric.Operators || [];
  if (typeof stored === 'string' && Ops.includes(stored)) return stored;
  const Default = opField ? Text(opField.Default) : '';
  if (Default && Ops.includes(Default)) return Default;
  return String(metric.DefaultOperator || Ops[0] || '');
}

export interface ConditionInput {
  kind: 'number' | 'select' | 'text';
  /** The text in the box (or the picked option's value). */
  value: string;
  options: Array<{ value: string; label: string }>;
  min?: number;
  max?: number;
}

export interface ConditionDraft {
  on: boolean;
  op: string;
  v: string;
  v2: string;
}

export interface ConditionShape {
  /** Choices for the operator, drawn only when there is more than one. */
  operators: Array<{ value: string; label: string }>;
  /** "Expected", or the whole expectation when there is nothing to pick. */
  operatorText: string;
  input: ConditionInput | null;
  input2: ConditionInput | null;
  showInput: boolean;
  showInput2: boolean;
  unit: string;
}

function InputFor(field: SettingField | undefined, value: string): ConditionInput | null {
  if (!field) return null;
  const Kind = field.Type === 'number' ? 'number' : field.Type === 'select' ? 'select' : 'text';
  return {
    kind: Kind,
    value,
    options: Kind === 'select' ? FieldOptions(field) : [],
    min: field.Min,
    max: field.Max,
  };
}

/** A row's editable state, from the terminal's stored settings. */
export function ConditionDraftOf(
  catalog: FreeKioskMetricCatalog | null,
  settings: Settings | null | undefined,
  metric: FreeKioskMetricView
): ConditionDraft {
  const Fields = AlarmFieldsOf(catalog);
  const Keys = AlarmKeys(metric.Key);
  const Stored = settings || {};
  const Value = (Key: string) => {
    const Field = Fields.get(Key);
    const Raw = Stored[Key];
    const Has = Raw !== undefined && Raw !== null && Raw !== '';
    return Has ? Text(Raw) : Text(Field?.Default);
  };
  const OnRaw = Stored[Keys.On];
  return {
    on: OnRaw === true || OnRaw === 'true',
    op: ResolveOperator(metric, Fields.get(Keys.Op), Stored[Keys.Op]),
    v: Value(Keys.V),
    v2: Value(Keys.V2),
  };
}

/** How a row's condition is drawn for a draft: which inputs, which picker, what words. */
export function ConditionShapeOf(
  catalog: FreeKioskMetricCatalog | null,
  metric: FreeKioskMetricView,
  draft: ConditionDraft
): ConditionShape {
  const Fields = AlarmFieldsOf(catalog);
  const Keys = AlarmKeys(metric.Key);
  const OpField = Fields.get(Keys.Op);
  const Ops = metric.Operators || [];
  const FromField = OpField ? FieldOptions(OpField) : [];
  const Operators =
    Ops.length > 1
      ? FromField.length
        ? FromField
        : Ops.map((Op) => ({ value: Op, label: OPERATOR_LABELS[Op] || Op }))
      : [];
  const Lone = OPERATOR_LABELS[draft.op] || draft.op;
  const Input = InputFor(Fields.get(Keys.V), draft.v);
  const Input2 = InputFor(Fields.get(Keys.V2), draft.v2);
  return {
    operators: Operators,
    operatorText: !Ops.length
      ? ''
      : Operators.length || draft.op === 'isNot'
        ? 'Expected'
        : `Expected ${Lone.toLowerCase()}`,
    input: Input,
    input2: Input2,
    showInput: !!Input && !EDGE_OPERATORS.includes(draft.op),
    showInput2: !!Input2 && RANGE_OPERATORS.includes(draft.op),
    unit: metric.ThresholdUnit || metric.Unit || '',
  };
}

function ParseNumber(raw: string, field: SettingField): number | null {
  const Source = raw.trim();
  const Fallback = Number(field.Default);
  let Parsed = Source === '' ? NaN : Number(Source);
  if (!Number.isFinite(Parsed)) Parsed = Number.isFinite(Fallback) ? Fallback : NaN;
  if (!Number.isFinite(Parsed)) return null;
  if (field.Min !== undefined && Parsed < field.Min) Parsed = field.Min;
  if (field.Max !== undefined && Parsed > field.Max) Parsed = field.Max;
  return Parsed;
}

/**
 * The settings one row saves. Only keys the catalogue declares are written
 * (the server drops any others), and a blank threshold falls back to the
 * field's default rather than arming an alarm with nothing to compare.
 */
export function RowSettings(
  catalog: FreeKioskMetricCatalog | null,
  metric: FreeKioskMetricView,
  draft: ConditionDraft
): Settings {
  const Fields = AlarmFieldsOf(catalog);
  const Keys = AlarmKeys(metric.Key);
  const Out: Settings = {};
  if (Fields.has(Keys.On)) Out[Keys.On] = !!draft.on;
  const OpField = Fields.get(Keys.Op);
  if (OpField) Out[Keys.Op] = ResolveOperator(metric, OpField, draft.op);
  for (const [Key, Raw] of [
    [Keys.V, draft.v],
    [Keys.V2, draft.v2],
  ] as const) {
    const Field = Fields.get(Key);
    if (!Field) continue;
    Out[Key] = Field.Type === 'number' ? ParseNumber(Raw, Field) : String(Raw);
  }
  return Out;
}

/** The setting a section's Monitor switch saves. Fixed sections have none. */
export function GroupSettings(
  catalog: FreeKioskMetricCatalog | null,
  section: string,
  monitored: boolean
): Settings {
  const Group = (catalog?.Groups || []).find((Entry) => Entry.Key === section);
  if (Group?.Fixed) return {};
  return { [GroupKey(section)]: monitored };
}

/**
 * The full Settings object an UpdateFreeKioskTerminal sends: the patch over a
 * FRESH read of the stored settings. The server replaces Settings whole, so a
 * patch sent alone would switch every other alarm off.
 */
export function MergeSettings(stored: Settings | null | undefined, patch: Settings): Settings {
  return { ...(stored || {}), ...patch };
}
