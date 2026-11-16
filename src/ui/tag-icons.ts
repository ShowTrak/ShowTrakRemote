// Tag icons: the desk names them in Bootstrap Icons, the app draws Material
// Community Icons.
//
// A tag's Icon is stored as a bare Bootstrap Icons name ("projector", no
// "bi-"), because that is what the desk renders on its tiles. The app has no
// Bootstrap font, so it maps the names an operator is likely to pick onto the
// closest Material glyph. Anything unmapped still saves exactly as typed (the
// desk will draw it) and is shown here as a plain tag.

import type { IconName } from './components';

/** A curated Bootstrap icon, with the glyph the app draws for it. */
export interface TagIconChoice {
  /** Bootstrap Icons name, as stored. */
  bi: string;
  glyph: IconName;
  label: string;
}

export const TAG_ICON_CHOICES: readonly TagIconChoice[] = [
  { bi: 'tag', glyph: 'tag-outline', label: 'Tag' },
  { bi: 'star', glyph: 'star-outline', label: 'Star' },
  { bi: 'lightning', glyph: 'lightning-bolt', label: 'Lightning' },
  { bi: 'projector', glyph: 'projector', label: 'Projector' },
  { bi: 'display', glyph: 'monitor', label: 'Display' },
  { bi: 'laptop', glyph: 'laptop', label: 'Laptop' },
  { bi: 'pc-display', glyph: 'desktop-classic', label: 'Computer' },
  { bi: 'tablet', glyph: 'tablet', label: 'Tablet' },
  { bi: 'phone', glyph: 'cellphone', label: 'Phone' },
  { bi: 'tv', glyph: 'television', label: 'TV' },
  { bi: 'speaker', glyph: 'speaker', label: 'Speaker' },
  { bi: 'volume-up', glyph: 'volume-high', label: 'Volume' },
  { bi: 'mic', glyph: 'microphone', label: 'Microphone' },
  { bi: 'headphones', glyph: 'headphones', label: 'Headphones' },
  { bi: 'music-note-beamed', glyph: 'music', label: 'Music' },
  { bi: 'camera-video', glyph: 'video', label: 'Video' },
  { bi: 'camera', glyph: 'camera', label: 'Camera' },
  { bi: 'lightbulb', glyph: 'lightbulb-outline', label: 'Lighting' },
  { bi: 'broadcast', glyph: 'broadcast', label: 'Broadcast' },
  { bi: 'wifi', glyph: 'wifi', label: 'Wi-Fi' },
  { bi: 'router', glyph: 'router-network', label: 'Router' },
  { bi: 'hdd-network', glyph: 'server', label: 'Server' },
  { bi: 'cpu', glyph: 'cpu-64-bit', label: 'CPU' },
  { bi: 'printer', glyph: 'printer', label: 'Printer' },
  { bi: 'controller', glyph: 'gamepad-variant', label: 'Controller' },
  { bi: 'battery-full', glyph: 'battery', label: 'Battery' },
  { bi: 'plug', glyph: 'power-plug', label: 'Power' },
  { bi: 'gear', glyph: 'cog', label: 'Gear' },
  { bi: 'wrench', glyph: 'wrench', label: 'Wrench' },
  { bi: 'flag', glyph: 'flag', label: 'Flag' },
  { bi: 'bookmark', glyph: 'bookmark', label: 'Bookmark' },
  { bi: 'heart', glyph: 'heart', label: 'Heart' },
  { bi: 'shield', glyph: 'shield', label: 'Shield' },
  { bi: 'exclamation-triangle', glyph: 'alert', label: 'Warning' },
  { bi: 'fire', glyph: 'fire', label: 'Fire' },
  { bi: 'bell', glyph: 'bell', label: 'Bell' },
  { bi: 'eye', glyph: 'eye', label: 'Eye' },
  { bi: 'clock', glyph: 'clock-outline', label: 'Clock' },
  { bi: 'palette', glyph: 'palette', label: 'Palette' },
  { bi: 'gem', glyph: 'diamond-stone', label: 'Gem' },
  { bi: 'house', glyph: 'home', label: 'Home' },
  { bi: 'geo-alt', glyph: 'map-marker', label: 'Location' },
  { bi: 'person', glyph: 'account', label: 'Person' },
  { bi: 'people', glyph: 'account-group', label: 'People' },
];

const BY_NAME = new Map(TAG_ICON_CHOICES.map((Choice) => [Choice.bi, Choice.glyph]));

/** Strip a stray "bi-" / "bi " prefix and whitespace, as the server does. */
export function NormalizeTagIcon(Raw: string | null | undefined): string {
  return String(Raw || '')
    .trim()
    .replace(/^bi[-\s]+/i, '')
    .toLowerCase();
}

/** The glyph to draw for a stored Bootstrap name: mapped, or a plain tag. */
export function TagIconGlyph(Raw: string | null | undefined): IconName {
  const Name = NormalizeTagIcon(Raw);
  // "-fill" variants share the outline's glyph here.
  return BY_NAME.get(Name) || BY_NAME.get(Name.replace(/-fill$/, '')) || 'tag-outline';
}
