// Turning a flat entity list into the workspace layout.
//
// Extracted from the screen because it is pure, load-bearing, and has three
// edge cases that are invisible until they bite: a group the server has not
// sent, an empty group, and an entity with no group at all. The repo runs no
// jsdom, so pure logic is pulled out deliberately in order to be testable.

import type { ClientView, GroupView } from '@showtrak/server-sdk';

/** A group and its members, or the catch-all for anything ungrouped. */
export interface Section {
  key: string;
  title: string;
  slug: string | null;
  members: ClientView[];
}

/**
 * Group the entities the way the workspace is organised.
 *
 * Groups keep their configured order (Weight), because that order is a decision
 * the operator made - re-sorting alphabetically would scramble a rig laid out to
 * match the physical room. Empty groups are dropped: a heading with nothing
 * under it is noise on a screen this dense.
 *
 * Anything ungrouped lands in a trailing catch-all rather than being hidden. An
 * entity that exists but appears nowhere is the one failure this screen must not
 * have.
 */
export function BuildSections(clients: ClientView[], groups: GroupView[]): Section[] {
  const ByGroup = new Map<number, ClientView[]>();
  const Ungrouped: ClientView[] = [];

  for (const Client of clients) {
    if (typeof Client.GroupID === 'number') {
      const Existing = ByGroup.get(Client.GroupID);
      if (Existing) Existing.push(Client);
      else ByGroup.set(Client.GroupID, [Client]);
    } else {
      Ungrouped.push(Client);
    }
  }

  const Ordered = [...groups].sort((A, B) => (A.Weight ?? 0) - (B.Weight ?? 0));
  const Sections: Section[] = [];

  for (const Group of Ordered) {
    const Members = ByGroup.get(Group.GroupID);
    if (!Members || !Members.length) continue;
    Sections.push({
      key: `group-${Group.GroupID}`,
      title: Group.Title || Group.Slug || `Group ${Group.GroupID}`,
      slug: Group.Slug ?? null,
      members: Members,
    });
    ByGroup.delete(Group.GroupID);
  }

  // A client whose group the server has not sent (or has since deleted) would
  // otherwise vanish. Fold those in with the genuinely ungrouped.
  for (const Orphans of ByGroup.values()) Ungrouped.push(...Orphans);

  if (Ungrouped.length) {
    Sections.push({ key: 'ungrouped', title: 'Ungrouped', slug: null, members: Ungrouped });
  }

  return Sections;
}
