// The scope model: WHICH machines something applies to.
//
// A scope backs tag membership, alert-rule targets and script whitelists, and
// is stored on the server as
//   { Workspace: boolean, Groups: GroupID[], Clients: ScopedID[], Tags: TagID[] }
// where the four arms are a UNION: an entity is covered when any arm names it.
//
// This is a port of the desk's src/UI/js/app/lib/scope-model.ts and
// scope-matching.ts, kept pure (no React, no session) so the round trip
//   stored scope -> what the picker shows -> stored scope
// can be pinned by node tests. That round trip runs every time an editor opens
// and saves, and if it is not stable then merely opening a rule and pressing
// save silently changes who it covers.
//
// Scoped IDs are the strings stored in `Scope.Clients`:
//   <uuid>          a ShowTrak client, a dummy client or a FreeKiosk terminal
//   monitor:<id>    a monitoring target
//   check:<id>      one check on a monitoring target (alert rules only)
// Note the asymmetry with the SDK's pushed UUIDs, which prefix dummies and
// kiosks (`dummy:<uuid>`, `kiosk:<uuid>`): a scope stores those BARE. Getting it
// wrong is silent - the scope simply never matches - so go through
// ScopedIDForClientView rather than using a pushed UUID directly.
//
// Groups and tags behave differently, on purpose. A GROUP has a fixed member
// list, so ticking every member collapses back to the group (and future members
// are covered too); unticking one member lists the rest individually. A TAG's
// membership is itself a scope that may name other tags, so a tag is only ever
// an explicit token: never inferred from the entities it covers today, and never
// collapsed into them.
//
// Typical use from an editor (see src/ui/scope-picker.tsx for the component):
//
//   const Model = BuildScopeModel({ Entities: EntitiesFromClientViews(Clients), Groups, Tags });
//   const Next = ToggleScopeEntity(Value, Model, 'monitor:3', true);
//   const Covered = ResolveTagCoverage(Next, Model, Tags); // ScopedID -> tag labels

// --- Shapes --------------------------------------------------------------------

/** A stored scope, normalised: every arm present, deduplicated. */
export interface Scope {
  Workspace: boolean;
  Groups: number[];
  Clients: string[];
  Tags: number[];
}

/** Anything scope-shaped: a wire view, an editor draft, or nothing at all. */
export type ScopeInput =
  | {
      Workspace?: unknown;
      Groups?: unknown;
      Clients?: unknown;
      Tags?: unknown;
    }
  | null
  | undefined;

export type ScopeEntityKind = 'client' | 'monitor' | 'check' | 'dummy' | 'freekiosk';

/** One selectable row: a machine, a monitor, or a monitor's check. */
export interface ScopeEntity {
  Kind: ScopeEntityKind;
  /** What the scope stores for it (see the header). */
  ScopedID: string;
  Label: string;
  /** A second line: hostname, address, DummyID. */
  Detail?: string | null;
  GroupID: number | null;
  Weight?: number;
  /** For a check: its monitor's ScopedID, so the picker can nest it. */
  ParentScopedID?: string;
}

export interface ScopeGroupNode {
  GroupID: number;
  Label: string;
  Children: ScopeEntity[];
  /** Children's ScopedIDs, in display order. */
  ChildIDs: string[];
}

export interface ScopeTagNode {
  TagID: number;
  Label: string;
  Colour?: number;
  Icon?: string | null;
}

export interface ScopeModel {
  Tags: ScopeTagNode[];
  Groups: ScopeGroupNode[];
  Ungrouped: ScopeEntity[];
  /** Every entity's ScopedID, groups first then ungrouped, in display order. */
  AllIDs: string[];
  AllIDSet: Set<string>;
  EntityByID: Map<string, ScopeEntity>;
}

/** The minimum of a group the model needs (a GroupView fits). */
export interface ScopeGroupLike {
  GroupID: number;
  Title?: string | null;
  Weight?: number;
}

/** The minimum of a tag the model needs (a TagView fits). */
export interface ScopeTagLike {
  TagID: number;
  Slug?: string | null;
  Colour?: number;
  Icon?: string | null;
  Scope?: ScopeInput;
}

/** The minimum of a pushed ClientView the model needs. */
export interface ClientViewLike {
  Type?: string;
  UUID: string;
  Slug?: string | null;
  Nickname?: string | null;
  Hostname?: string | null;
  GroupID?: number | null;
  Weight?: number;
}

/** A monitor as GetAllMonitoringTargets returns it, for its checks. */
export interface MonitorWithChecks {
  TargetID: number;
  Nickname?: string | null;
  Address?: string | null;
  Checks?: Array<{
    CheckID: number;
    Name?: string | null;
    Address?: string | null;
    Method?: string | null;
  }> | null;
}

// --- Normalising -----------------------------------------------------------------

/** A scope covering nothing. */
export function EmptyScope(): Scope {
  return { Workspace: false, Groups: [], Clients: [], Tags: [] };
}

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
 * Any scope-shaped value as a clean Scope: arms present, IDs coerced and
 * deduplicated, blank client entries dropped. An absent scope is an EMPTY one
 * here - what absence means (a tag with no scope covers nothing; a script with
 * no whitelist runs anywhere) is the caller's decision, not the model's.
 */
export function NormalizeScope(Input: ScopeInput): Scope {
  if (!Input || typeof Input !== 'object') return EmptyScope();
  const Clients: string[] = [];
  for (const Value of Array.isArray(Input.Clients) ? Input.Clients : []) {
    const Text = String(Value ?? '').trim();
    if (Text && !Clients.includes(Text)) Clients.push(Text);
  }
  return {
    Workspace: !!Input.Workspace,
    Groups: PositiveInts(Input.Groups, true),
    Clients,
    Tags: PositiveInts(Input.Tags, false),
  };
}

/** Whether two scopes store the same thing (order-insensitive). */
export function ScopesEqual(A: ScopeInput, B: ScopeInput): boolean {
  const X = NormalizeScope(A);
  const Y = NormalizeScope(B);
  const Same = <T>(P: T[], Q: T[]) => P.length === Q.length && P.every((V) => Q.includes(V));
  return (
    X.Workspace === Y.Workspace &&
    Same(X.Groups, Y.Groups) &&
    Same(X.Clients, Y.Clients) &&
    Same(X.Tags, Y.Tags)
  );
}

/** Whether a scope names nothing at all. */
export function IsScopeEmpty(Input: ScopeInput): boolean {
  const S = NormalizeScope(Input);
  return !S.Workspace && !S.Groups.length && !S.Clients.length && !S.Tags.length;
}

// --- Scoped IDs ----------------------------------------------------------------

// The SDK pushes every entity kind into one list with a prefixed UUID. Monitors
// keep their prefix in a scope; dummies and kiosks are stored bare.
const BARE_PREFIXES = ['dummy:', 'kiosk:'];

/** The ScopedID a scope stores for a pushed entity. */
export function ScopedIDForClientView(View: Pick<ClientViewLike, 'UUID'>): string {
  const UUID = String(View.UUID || '');
  for (const Prefix of BARE_PREFIXES) {
    if (UUID.startsWith(Prefix)) return UUID.slice(Prefix.length);
  }
  return UUID;
}

/** The kind of entity a pushed view is. */
export function ScopeKindForClientView(View: ClientViewLike): ScopeEntityKind {
  const Type = String(View.Type || '');
  if (Type === 'monitor' || View.UUID.startsWith('monitor:')) return 'monitor';
  if (Type === 'dummy' || View.UUID.startsWith('dummy:')) return 'dummy';
  if (Type === 'freekiosk' || View.UUID.startsWith('kiosk:')) return 'freekiosk';
  return 'client';
}

// --- Building the model -------------------------------------------------------------

/**
 * Picker rows from the session's pushed entity list (useClients()), plus each
 * monitor's checks when `Monitors` is given (from GetAllMonitoringTargets).
 * `Kinds` limits which kinds appear; it defaults to every kind except checks,
 * which only alert rules can target.
 */
export function EntitiesFromClientViews(
  Views: readonly ClientViewLike[],
  Options: { Kinds?: readonly ScopeEntityKind[]; Monitors?: readonly MonitorWithChecks[] } = {}
): ScopeEntity[] {
  const Kinds = new Set<ScopeEntityKind>(
    Options.Kinds && Options.Kinds.length
      ? Options.Kinds
      : ['client', 'monitor', 'dummy', 'freekiosk']
  );
  const Out: ScopeEntity[] = [];
  const MonitorGroups = new Map<
    string,
    { GroupID: number | null; Weight: number; Label: string }
  >();
  for (const View of Views) {
    if (!View || !View.UUID) continue;
    const Kind = ScopeKindForClientView(View);
    const ScopedID = ScopedIDForClientView(View);
    const Label = String(View.Nickname || View.Hostname || View.Slug || ScopedID);
    const GroupID = typeof View.GroupID === 'number' ? View.GroupID : null;
    if (Kind === 'monitor')
      MonitorGroups.set(ScopedID, { GroupID, Weight: View.Weight ?? 0, Label });
    if (!Kinds.has(Kind)) continue;
    Out.push({
      Kind,
      ScopedID,
      Label,
      Detail:
        View.Nickname && View.Hostname && View.Hostname !== View.Nickname ? View.Hostname : null,
      GroupID,
      Weight: View.Weight ?? 0,
    });
  }
  if (Kinds.has('check')) {
    for (const Monitor of Options.Monitors || []) {
      if (!Monitor || Monitor.TargetID == null) continue;
      const Parent = `monitor:${Monitor.TargetID}`;
      const Known = MonitorGroups.get(Parent);
      const MonitorLabel = Known?.Label || Monitor.Nickname || Monitor.Address || Parent;
      for (const Check of Monitor.Checks || []) {
        if (!Check || Check.CheckID == null) continue;
        const CheckLabel =
          Check.Name || Check.Address || `${String(Check.Method || '').toUpperCase()} check`;
        Out.push({
          Kind: 'check',
          ScopedID: `check:${Check.CheckID}`,
          Label: `${MonitorLabel} · ${CheckLabel}`,
          Detail: Check.Name && Check.Address ? Check.Address : null,
          GroupID: Known?.GroupID ?? null,
          Weight: Known?.Weight ?? 0,
          ParentScopedID: Kinds.has('monitor') ? Parent : undefined,
        });
      }
    }
  }
  return Out;
}

function ByWeightThenLabel(
  A: { Weight?: number; Label: string },
  B: { Weight?: number; Label: string }
): number {
  const Delta = (A.Weight ?? 0) - (B.Weight ?? 0);
  return Delta !== 0 ? Delta : A.Label.localeCompare(B.Label);
}

/**
 * The tree the picker renders: tags, groups with their members, then the
 * ungrouped. `ExcludeTagID` hides the tag being edited, which must never be
 * offered as a member of itself.
 */
export function BuildScopeModel(Source: {
  Entities: readonly ScopeEntity[];
  Groups: readonly ScopeGroupLike[];
  Tags?: readonly ScopeTagLike[];
  ExcludeTagID?: number | null;
}): ScopeModel {
  const Groups: ScopeGroupNode[] = [...Source.Groups]
    .map((Group) => ({
      GroupID: Group.GroupID,
      Label: Group.Title || `Group ${Group.GroupID}`,
      Weight: Group.Weight ?? 0,
    }))
    .sort(ByWeightThenLabel)
    .map((Group) => ({ GroupID: Group.GroupID, Label: Group.Label, Children: [], ChildIDs: [] }));
  const GroupByID = new Map(Groups.map((Group) => [Group.GroupID, Group]));

  // Tags arrive in the operator's own order (Weight, from the tag manager), so
  // they are kept as they are rather than re-sorted.
  const Tags: ScopeTagNode[] = (Source.Tags || [])
    .filter((Tag) => Tag && Tag.TagID != null)
    .filter(
      (Tag) => Source.ExcludeTagID == null || Number(Tag.TagID) !== Number(Source.ExcludeTagID)
    )
    .map((Tag) => ({
      TagID: Number(Tag.TagID),
      Label: Tag.Slug || `Tag ${Tag.TagID}`,
      Colour: Tag.Colour,
      Icon: Tag.Icon,
    }));

  const Ungrouped: ScopeEntity[] = [];
  const EntityByID = new Map<string, ScopeEntity>();
  for (const Entity of [...Source.Entities].sort(ByWeightThenLabel)) {
    if (EntityByID.has(Entity.ScopedID)) continue;
    EntityByID.set(Entity.ScopedID, Entity);
    const Group = Entity.GroupID == null ? undefined : GroupByID.get(Entity.GroupID);
    if (!Group) {
      Ungrouped.push(Entity);
      continue;
    }
    Group.Children.push(Entity);
    Group.ChildIDs.push(Entity.ScopedID);
  }

  const AllIDs: string[] = [];
  for (const Group of Groups) AllIDs.push(...Group.ChildIDs);
  for (const Entity of Ungrouped) AllIDs.push(Entity.ScopedID);
  return { Tags, Groups, Ungrouped, AllIDs, AllIDSet: new Set(AllIDs), EntityByID };
}

// --- Selection ----------------------------------------------------------------------

/**
 * The entities a scope names DIRECTLY (workspace, groups, clients) that exist
 * in the model. Tags are deliberately left out: their membership is dynamic and
 * may nest, and folding it in here would let the group collapse below rewrite a
 * tag into whichever machines carry it today. See ResolveTagCoverage for the
 * display-only counterpart.
 */
export function ResolveDirectSelection(Input: ScopeInput, Model: ScopeModel): Set<string> {
  const S = NormalizeScope(Input);
  if (S.Workspace) return new Set(Model.AllIDs);
  const Selected = new Set<string>();
  for (const Group of Model.Groups) {
    if (!S.Groups.includes(Group.GroupID)) continue;
    for (const ID of Group.ChildIDs) Selected.add(ID);
  }
  for (const ID of S.Clients) if (Model.AllIDSet.has(ID)) Selected.add(ID);
  return Selected;
}

/**
 * The parts of a scope the model cannot show: client IDs it does not know (an
 * entity deleted since, or a check whose monitor list did not load) and groups
 * that no longer exist. Collapse carries these through untouched, so opening
 * and saving never silently narrows a scope; the picker lists them so the
 * operator can remove them deliberately.
 */
export function UnknownScopeParts(
  Input: ScopeInput,
  Model: ScopeModel
): { Clients: string[]; Groups: number[] } {
  const S = NormalizeScope(Input);
  if (S.Workspace) return { Clients: [], Groups: [] };
  const KnownGroups = new Set(Model.Groups.map((Group) => Group.GroupID));
  return {
    Clients: S.Clients.filter((ID) => !Model.AllIDSet.has(ID)),
    Groups: S.Groups.filter((ID) => !KnownGroups.has(ID)),
  };
}

/**
 * Collapse a set of directly-selected entities back into a stored scope:
 * everything selected becomes Workspace, every member of a group becomes the
 * group, the rest are listed. `Keep` carries tags and unknown parts through.
 *
 * An empty group never collapses (there is nothing to select), but a group the
 * scope already named stays named while it is empty, so a rule aimed at a group
 * that is momentarily empty keeps covering its future members.
 */
export function CollapseSelection(
  Selected: Iterable<string>,
  Model: ScopeModel,
  Keep: { Tags?: number[]; UnknownClients?: string[]; Groups?: number[] } = {}
): Scope {
  const Set_ = new Set(Selected);
  const Tags = (Keep.Tags || []).slice();
  if (Model.AllIDs.length && Model.AllIDs.every((ID) => Set_.has(ID))) {
    return { Workspace: true, Groups: [], Clients: [], Tags };
  }
  const Out: Scope = { Workspace: false, Groups: [], Clients: [], Tags };
  const Covered = new Set<string>();
  for (const Group of Model.Groups) {
    const Full = Group.ChildIDs.length
      ? Group.ChildIDs.every((ID) => Set_.has(ID))
      : (Keep.Groups || []).includes(Group.GroupID);
    if (!Full) continue;
    Out.Groups.push(Group.GroupID);
    for (const ID of Group.ChildIDs) Covered.add(ID);
  }
  for (const ID of Model.AllIDs) {
    if (Set_.has(ID) && !Covered.has(ID)) Out.Clients.push(ID);
  }
  for (const ID of Keep.UnknownClients || []) if (!Out.Clients.includes(ID)) Out.Clients.push(ID);
  for (const ID of Keep.Groups || []) {
    // Unknown groups (deleted, or filtered out of this model) are carried as-is.
    if (!Model.Groups.some((Group) => Group.GroupID === ID) && !Out.Groups.includes(ID)) {
      Out.Groups.push(ID);
    }
  }
  return Out;
}

// Re-collapse after editing the direct selection, carrying tags and unknowns.
function Recollapse(S: Scope, Model: ScopeModel, Selected: Set<string>): Scope {
  const Unknown = UnknownScopeParts(S, Model);
  return CollapseSelection(Selected, Model, {
    Tags: S.Tags,
    UnknownClients: Unknown.Clients,
    Groups: S.Groups,
  });
}

/** "All clients" on or off. It is absolute: on replaces everything else. */
export function ToggleScopeWorkspace(On: boolean): Scope {
  return On ? { Workspace: true, Groups: [], Clients: [], Tags: [] } : EmptyScope();
}

/** Add or remove a tag token. Never touches the entities the tag covers. */
export function ToggleScopeTag(Input: ScopeInput, TagID: number, On: boolean): Scope {
  const S = NormalizeScope(Input);
  const Tags = S.Tags.filter((ID) => ID !== TagID);
  if (On) Tags.push(TagID);
  return { ...S, Tags };
}

/**
 * Tick or untick a whole group. Unticking a group inside a Workspace scope
 * leaves everything else selected, listed (or collapsed) explicitly.
 */
export function ToggleScopeGroup(
  Input: ScopeInput,
  Model: ScopeModel,
  GroupID: number,
  On: boolean
): Scope {
  const S = NormalizeScope(Input);
  const Selected = ResolveDirectSelection(S, Model);
  const Group = Model.Groups.find((Entry) => Entry.GroupID === GroupID);
  // Unticking: the group itself must go even if it is empty or unknown.
  const Base = On ? S : { ...S, Groups: S.Groups.filter((ID) => ID !== GroupID) };
  if (!Group) {
    return On && !Base.Groups.includes(GroupID)
      ? { ...Base, Groups: [...Base.Groups, GroupID] }
      : Base;
  }
  for (const ID of Group.ChildIDs) {
    if (On) Selected.add(ID);
    else Selected.delete(ID);
  }
  // An empty group can only be stored by name; there are no members to tick.
  const Keep = On && !Group.ChildIDs.length ? { ...Base, Groups: [...Base.Groups, GroupID] } : Base;
  return Recollapse(Keep, Model, Selected);
}

/** Tick or untick one entity (or check). */
export function ToggleScopeEntity(
  Input: ScopeInput,
  Model: ScopeModel,
  ScopedID: string,
  On: boolean
): Scope {
  const S = NormalizeScope(Input);
  if (!Model.AllIDSet.has(ScopedID)) {
    // Not in the model: an unknown leftover. Only removal makes sense.
    return {
      ...S,
      Clients: On
        ? [...S.Clients.filter((ID) => ID !== ScopedID), ScopedID]
        : S.Clients.filter((ID) => ID !== ScopedID),
    };
  }
  const Selected = ResolveDirectSelection(S, Model);
  if (On) Selected.add(ScopedID);
  else Selected.delete(ScopedID);
  // A group is "every member", so unticking one member drops the group token
  // and the remaining members are listed individually.
  const Entity = Model.EntityByID.get(ScopedID);
  const Base =
    !On && Entity && Entity.GroupID != null
      ? { ...S, Groups: S.Groups.filter((ID) => ID !== Entity.GroupID) }
      : S;
  return Recollapse(Base, Model, Selected);
}

/** Remove an unknown group ID left in a scope. */
export function RemoveScopeGroup(Input: ScopeInput, GroupID: number): Scope {
  const S = NormalizeScope(Input);
  return { ...S, Groups: S.Groups.filter((ID) => ID !== GroupID) };
}

/** Tri-state for a group's checkbox. */
export function GroupSelectionState(
  Input: ScopeInput,
  Model: ScopeModel,
  GroupID: number
): 'all' | 'some' | 'none' {
  const S = NormalizeScope(Input);
  if (S.Workspace || S.Groups.includes(GroupID)) return 'all';
  const Group = Model.Groups.find((Entry) => Entry.GroupID === GroupID);
  if (!Group || !Group.ChildIDs.length) return 'none';
  const Selected = ResolveDirectSelection(S, Model);
  const Count = Group.ChildIDs.filter((ID) => Selected.has(ID)).length;
  return Count === 0 ? 'none' : Count === Group.ChildIDs.length ? 'all' : 'some';
}

/** Tri-state for the "All clients" checkbox. */
export function WorkspaceSelectionState(
  Input: ScopeInput,
  Model: ScopeModel
): 'all' | 'some' | 'none' {
  const S = NormalizeScope(Input);
  if (S.Workspace) return 'all';
  const Count = ResolveDirectSelection(S, Model).size;
  return Count === 0
    ? 'none'
    : Model.AllIDs.length && Count === Model.AllIDs.length
      ? 'all'
      : 'some';
}

// --- Matching ------------------------------------------------------------------

/** How a scope covers an entity. `null` means it does not. */
export type ScopeMembershipKind = 'direct' | 'group' | 'tag' | 'workspace' | null;

/** The identity a scope is matched against. */
export interface ScopeMatchEntity {
  ScopedID: string;
  GroupID?: number | null;
}

function IndexTags(Tags: readonly ScopeTagLike[] | null | undefined): Map<number, ScopeTagLike> {
  const Index = new Map<number, ScopeTagLike>();
  for (const Tag of Tags || [])
    if (Tag && Number.isFinite(Number(Tag.TagID))) Index.set(Number(Tag.TagID), Tag);
  return Index;
}

function DirectKind(S: Scope, Entity: ScopeMatchEntity): ScopeMembershipKind {
  if (S.Clients.includes(Entity.ScopedID)) return 'direct';
  if (S.Workspace) return 'workspace';
  if (Entity.GroupID != null && S.Groups.includes(Number(Entity.GroupID))) return 'group';
  return null;
}

function CoversViaTags(
  S: Scope,
  Entity: ScopeMatchEntity,
  TagsByID: Map<number, ScopeTagLike>,
  Visited: Set<number>
): boolean {
  for (const TagID of S.Tags) {
    // Already walked on this traversal: revisiting can only loop (A absorbs B
    // absorbs A is something an operator can author).
    if (Visited.has(TagID)) continue;
    Visited.add(TagID);
    const Tag = TagsByID.get(TagID);
    // A deleted tag still named by a stale scope contributes nothing.
    if (!Tag || !Tag.Scope) continue;
    const Inner = NormalizeScope(Tag.Scope);
    if (DirectKind(Inner, Entity) !== null) return true;
    if (CoversViaTags(Inner, Entity, TagsByID, Visited)) return true;
  }
  return false;
}

/**
 * Why a scope covers an entity, or null. Only `direct` membership can be
 * toggled off for one entity; revoking a group, tag or workspace membership
 * would rewrite the scope for every other entity it covers.
 */
export function ScopeMembershipKindFor(
  Input: ScopeInput,
  Entity: ScopeMatchEntity | null | undefined,
  Tags?: readonly ScopeTagLike[] | null
): ScopeMembershipKind {
  if (!Input || !Entity || !Entity.ScopedID) return null;
  const S = NormalizeScope(Input);
  const Direct = DirectKind(S, Entity);
  if (Direct) return Direct;
  return CoversViaTags(S, Entity, IndexTags(Tags), new Set()) ? 'tag' : null;
}

/** Whether a scope covers an entity by any route, expanding nested tags. */
export function ScopeCoversEntity(
  Input: ScopeInput,
  Entity: ScopeMatchEntity | null | undefined,
  Tags?: readonly ScopeTagLike[] | null
): boolean {
  return ScopeMembershipKindFor(Input, Entity, Tags) !== null;
}

/**
 * Which of the scope's TAGS cover each entity: ScopedID → covering tag labels.
 * Display only: the picker shows these entities as covered "by <tag>" and
 * locked, because the only way to drop one is to edit the tag.
 */
export function ResolveTagCoverage(
  Input: ScopeInput,
  Model: ScopeModel,
  Tags: readonly ScopeTagLike[] | null | undefined
): Map<string, string[]> {
  const S = NormalizeScope(Input);
  const Coverage = new Map<string, string[]>();
  if (!S.Tags.length) return Coverage;
  const Index = IndexTags(Tags);
  const Entities = [...Model.EntityByID.values()];
  for (const TagID of S.Tags) {
    const Label =
      Model.Tags.find((Tag) => Tag.TagID === TagID)?.Label ||
      Index.get(TagID)?.Slug ||
      `Tag ${TagID}`;
    for (const Entity of Entities) {
      if (!ScopeCoversEntity({ Tags: [TagID] }, Entity, Tags)) continue;
      const Existing = Coverage.get(Entity.ScopedID);
      if (Existing) Existing.push(Label);
      else Coverage.set(Entity.ScopedID, [Label]);
    }
  }
  return Coverage;
}

/** Every entity the scope covers by any route, tags expanded. */
export function ResolveCoveredIDs(
  Input: ScopeInput,
  Model: ScopeModel,
  Tags: readonly ScopeTagLike[] | null | undefined
): Set<string> {
  const Out = ResolveDirectSelection(Input, Model);
  for (const ID of ResolveTagCoverage(Input, Model, Tags).keys()) Out.add(ID);
  return Out;
}

// --- Single-entity editing ----------------------------------------------------------

/**
 * Add or remove one ScopedID from a scope's Clients, leaving everything else
 * alone. This is what a per-entity tag picker does: it can only ever revoke a
 * `direct` membership (see ScopeMembershipKindFor).
 */
export function SetScopeClient(Input: ScopeInput, ScopedID: string, On: boolean): Scope {
  const S = NormalizeScope(Input);
  const Clients = S.Clients.filter((ID) => ID !== ScopedID);
  if (On) Clients.push(ScopedID);
  return { ...S, Clients };
}

// --- Summary ------------------------------------------------------------------------

/** A one-line summary for a button: "All clients", "FOH", "FOH +3", or the placeholder. */
export function SummarizeScope(
  Input: ScopeInput,
  Model: ScopeModel,
  Placeholder = 'Nothing selected'
): string {
  const S = NormalizeScope(Input);
  if (S.Workspace) return 'All clients';
  const Labels: string[] = [];
  for (const TagID of S.Tags) {
    Labels.push(Model.Tags.find((Tag) => Tag.TagID === TagID)?.Label || `Tag ${TagID}`);
  }
  for (const GroupID of S.Groups) {
    Labels.push(
      Model.Groups.find((Group) => Group.GroupID === GroupID)?.Label || `Group ${GroupID}`
    );
  }
  for (const ID of S.Clients) Labels.push(Model.EntityByID.get(ID)?.Label || ID);
  if (!Labels.length) return Placeholder;
  return Labels.length === 1 ? Labels[0]! : `${Labels[0]} +${Labels.length - 1}`;
}

/** Whether a label matches a search needle (already lower-cased and trimmed). */
export function MatchesScopeSearch(Label: string, Needle: string): boolean {
  return !Needle || Label.toLowerCase().includes(Needle);
}
