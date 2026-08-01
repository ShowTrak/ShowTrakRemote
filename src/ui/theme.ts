// Visual language.
//
// Dark-first and high contrast, because this gets used backstage in the dark, at
// speed, one-handed. Nothing here is a matter of taste that a light theme could
// reasonably invert: a status colour that reads differently on the phone than on
// the desk is a bug, not a preference.
//
// The STATUS colours are NOT defined here. They come from the SDK, which mirrors
// the exact values the ShowTrak desktop paints its tiles with — so a tile that
// reads DEGRADED on the desk reads DEGRADED in your hand, with no second palette
// to drift.

export const Colours = {
  // Near-black rather than pure black: pure black hides the elevation between
  // surfaces, and every screen here is a stack of cards.
  Background: '#101014',
  Surface: '#191920',
  SurfaceRaised: '#22222c',
  Border: '#2e2e3a',

  Text: '#f2f2f5',
  TextMuted: '#9a9aab',
  TextFaint: '#6a6a7a',

  Accent: '#3498db',
  AccentText: '#ffffff',

  // Reserved for the two states that must never be mistaken for each other at a
  // glance: SHOW mode (live, don't touch) and a destructive action.
  Show: '#2ecc71',
  Edit: '#e67e22',
  Danger: '#e74c3c',
} as const;

export const Spacing = {
  Tight: 4,
  Small: 8,
  Medium: 12,
  Large: 16,
  XLarge: 24,
} as const;

export const Radius = {
  Small: 8,
  Medium: 12,
  Large: 18,
} as const;

// 44pt is Apple's minimum touch target and Android's is 48dp. Show work is done
// while moving, in the dark, so the floor here is the larger of the two rather
// than the smaller.
export const MinTouchTarget = 48;

export const FontSize = {
  Caption: 12,
  Body: 15,
  Title: 18,
  Heading: 22,
  Display: 30,
} as const;
