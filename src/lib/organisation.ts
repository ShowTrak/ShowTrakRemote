// Rules for the group and tag managers, kept pure so they can be tested.
//
// The server re-validates everything; these exist so the phone can say what is
// wrong BEFORE a round trip, in the same words, and so the small conversions
// (a group's width, a key bind's label, a move up a list) are written once.

/** The parts of a group these helpers read (a GroupView fits). */
export interface GroupLike {
  GroupID: number;
  Title?: string | null;
  isFullWidth?: boolean;
  ColumnSpan?: number;
  KeyBind?: string | null;
}

/**
 * Why a group title cannot be used, or null. 3–32 characters, and no other
 * group may already have it in any letter case: the desk refuses duplicates,
 * because two groups called "FOH" are indistinguishable on a tile grid.
 */
export function GroupTitleProblem(
  Title: string,
  Groups: readonly GroupLike[],
  ExceptGroupID?: number | null
): string | null {
  const Trimmed = Title.trim();
  if (Trimmed.length < 3) return 'At least 3 characters.';
  if (Trimmed.length > 32) return 'At most 32 characters.';
  const Lower = Trimmed.toLowerCase();
  const Clash = Groups.some(
    (Group) => Group.GroupID !== ExceptGroupID && String(Group.Title || '').toLowerCase() === Lower
  );
  return Clash ? 'A group with this name already exists.' : null;
}

/** Why a slug cannot be used, or null: 1–64 of letters, digits, - and _. */
export function SlugProblem(Slug: string): string | null {
  const Trimmed = Slug.trim();
  if (!Trimmed) return 'Required.';
  if (Trimmed.length > 64) return 'At most 64 characters.';
  if (!/^[A-Za-z0-9_-]+$/.test(Trimmed)) return 'Only letters, numbers, - and _.';
  return null;
}

/** A group's width as one value: 'full', or a column count '1'–'6'. */
export type GroupWidth = 'full' | '1' | '2' | '3' | '4' | '5' | '6';

export const GROUP_WIDTH_OPTIONS: readonly { value: GroupWidth; label: string }[] = [
  { value: 'full', label: 'Full width' },
  { value: '1', label: '1 column' },
  { value: '2', label: '2 columns' },
  { value: '3', label: '3 columns' },
  { value: '4', label: '4 columns' },
  { value: '5', label: '5 columns' },
  { value: '6', label: '6 columns' },
];

/**
 * The width a group is drawn at. Full width wins over a stored span (the desk
 * keeps both, and SetColumnSpan is what turns full width off).
 */
export function GroupWidthOf(Group: GroupLike): GroupWidth {
  if (Group.isFullWidth) return 'full';
  const Span = Math.min(6, Math.max(1, Math.round(Number(Group.ColumnSpan) || 1)));
  return String(Span) as GroupWidth;
}

/** The rpc call that sets a width: [channel, args]. */
export function GroupWidthCall(
  GroupID: number,
  Width: GroupWidth
): ['Groups:SetFullWidth', [number, true]] | ['Groups:SetColumnSpan', [number, number]] {
  return Width === 'full'
    ? ['Groups:SetFullWidth', [GroupID, true]]
    : ['Groups:SetColumnSpan', [GroupID, Number(Width)]];
}

/** Every key a group can be bound to: the number row and the numpad. */
export const KEY_BINDS: readonly string[] = [
  ...Array.from({ length: 10 }, (_, N) => `Digit${N}`),
  ...Array.from({ length: 10 }, (_, N) => `Numpad${N}`),
];

/** "KB 3" for Digit3, "NP 3" for Numpad3, as on the desk; null when unbound. */
export function KeyBindLabel(KeyBind: string | null | undefined): string | null {
  const Match = /^(Digit|Numpad)([0-9])$/.exec(String(KeyBind || ''));
  if (!Match) return null;
  return `${Match[1] === 'Digit' ? 'KB' : 'NP'} ${Match[2]}`;
}

/** The group that already holds a key bind, other than this one. */
export function KeyBindHolder<G extends GroupLike>(
  KeyBind: string,
  Groups: readonly G[],
  ExceptGroupID: number
): G | undefined {
  return Groups.find((Group) => Group.GroupID !== ExceptGroupID && Group.KeyBind === KeyBind);
}

/**
 * Move one ID up (-1) or down (+1) an ordered list. Returns the same list when
 * the move would leave the ends, so a caller can skip the round trip.
 */
export function MoveInOrder<T>(Order: readonly T[], ID: T, Delta: -1 | 1): T[] {
  const Index = Order.indexOf(ID);
  const Target = Index + Delta;
  if (Index < 0 || Target < 0 || Target >= Order.length) return Order.slice();
  const Next = Order.slice();
  Next.splice(Index, 1);
  Next.splice(Target, 0, ID);
  return Next;
}

/** How a tag draws on a tile. Absent on the wire means 'name'. */
export type TagDisplay = 'hidden' | 'icon' | 'name' | 'both';

export const TAG_DISPLAY_OPTIONS: readonly { value: TagDisplay; label: string; detail: string }[] =
  [
    { value: 'name', label: 'Name', detail: 'The tag’s name on each tile' },
    { value: 'icon', label: 'Icon', detail: 'Just the icon, for tight tiles' },
    { value: 'both', label: 'Icon and name', detail: 'Both, side by side' },
    { value: 'hidden', label: 'Hidden', detail: 'Not drawn; still usable for targeting' },
  ];

export function TagDisplayOf(Raw: unknown): TagDisplay {
  const Value = String(Raw || '').toLowerCase();
  return Value === 'hidden' || Value === 'icon' || Value === 'both' ? Value : 'name';
}

/** The kinds of entity a group can hold, and the rpc call that moves each. */
export type MemberKind = 'client' | 'monitor' | 'dummy' | 'freekiosk';

/**
 * The rpc call that moves a pushed entity into a group (or out, with null):
 * [channel, args]. Each kind's update handler accepts a partial payload, so
 * only GroupID is sent: a monitor's Checks in particular must never be sent
 * from here, as a partial Checks list would replace the monitor's checks.
 */
export function MoveToGroupCall(
  Member: { UUID: string; Type?: string },
  GroupID: number | null
): [string, unknown[]] {
  const UUID = String(Member.UUID);
  if (UUID.startsWith('monitor:')) {
    return ['UpdateMonitoringTarget', [Number(UUID.slice(8)), { GroupID }]];
  }
  if (UUID.startsWith('dummy:')) return ['UpdateDummyClient', [UUID.slice(6), { GroupID }]];
  if (UUID.startsWith('kiosk:')) return ['UpdateFreeKioskTerminal', [UUID.slice(6), { GroupID }]];
  return ['UpdateClient', [UUID, { GroupID }]];
}
