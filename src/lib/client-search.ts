// The Clients tab's search, matching what the desk's Ctrl/Cmd+F matches on the
// fields a device has: name, hostname, address, slug, group and tag labels.
// Every word must match somewhere, so "foh proj" finds "FOH Projector 2".

import type { ClientView } from '@showtrak/server-sdk';

export function SearchWords(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

export function MatchesSearch(
  client: ClientView,
  words: readonly string[],
  groupTitle?: string | null,
  tagLabels: readonly string[] = []
): boolean {
  if (!words.length) return true;
  const Haystack = [
    client.Nickname,
    client.Hostname,
    client.IP,
    client.Slug,
    groupTitle,
    ...tagLabels,
  ]
    .filter((Part): Part is string => typeof Part === 'string' && Part.length > 0)
    .join('\n')
    .toLowerCase();
  return words.every((Word) => Haystack.includes(Word));
}
