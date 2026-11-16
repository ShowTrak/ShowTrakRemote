// Visual language, shared with the ShowTrak Portal app (ShowTrakPortalApp's
// src/ui/theme.ts) rather than invented, so someone who carries both apps sees
// one product: the same near-black with violet washes, the same cards, the same
// accent. Dark or light follows the system setting, as the Portal app does.
//
// What is ShowTrak Remote's own is the STATUS language. Online, degraded,
// offline and unassigned are the colours an operator reads from across a room,
// so they are defined once per scheme here and every surface that shows a
// status reads them from the palette. They are solid colours used as dots,
// accents and tinted badges, never as a fill under text, which is what lets the
// same four hues work on a dark and a light background alike.

import { createContext, useContext } from 'react';
import { useColorScheme } from 'react-native';
import type { ClientStatus } from '@showtrak/server-sdk';

export type Scheme = 'dark' | 'light';

export type Palette = {
  scheme: Scheme;
  Background: string;
  /** Translucent card over the background. */
  Surface: string;
  SurfaceRaised: string;
  SurfacePressed: string;
  Border: string;
  Text: string;
  TextMuted: string;
  TextFaint: string;
  Accent: string;
  AccentSoft: string;
  AccentText: string;
  Success: string;
  Warning: string;
  Danger: string;
  Info: string;
  Input: string;
  /** Header and tab bar. */
  Tab: string;
  /** Sheets and floating panels, which sit above cards and need to be opaque. */
  Sheet: string;
  /** The track under a meter or timeline. */
  Track: string;
  Status: Record<ClientStatus, string>;
  /** SHOW is live and hands off; EDIT has the workspace open. */
  Mode: { SHOW: string; EDIT: string };
};

export const Dark: Palette = {
  scheme: 'dark',
  Background: '#0b0d10',
  Surface: 'rgba(255, 255, 255, 0.05)',
  SurfaceRaised: '#181c24',
  SurfacePressed: 'rgba(255, 255, 255, 0.12)',
  Border: 'rgba(255, 255, 255, 0.10)',
  Text: '#f3f4f6',
  TextMuted: '#8a939b',
  TextFaint: 'rgba(255, 255, 255, 0.38)',
  Accent: '#883ae1',
  AccentSoft: 'rgba(147, 51, 234, 0.18)',
  AccentText: '#ffffff',
  Success: '#22c55e',
  Warning: '#eab308',
  Danger: '#ef4444',
  Info: '#3b82f6',
  Input: 'rgba(255, 255, 255, 0.06)',
  Tab: 'rgba(11, 13, 16, 0.94)',
  Sheet: '#14171d',
  Track: 'rgba(255, 255, 255, 0.08)',
  Status: { ONLINE: '#22c55e', DEGRADED: '#f97316', OFFLINE: '#ef4444', IDLE: '#8a939b' },
  Mode: { SHOW: '#22c55e', EDIT: '#f97316' },
};

export const Light: Palette = {
  scheme: 'light',
  Background: '#e8e8ec',
  Surface: 'rgba(255, 255, 255, 0.72)',
  SurfaceRaised: '#ffffff',
  SurfacePressed: 'rgba(0, 0, 0, 0.08)',
  Border: 'rgba(0, 0, 0, 0.12)',
  Text: '#111419',
  TextMuted: '#5b636b',
  TextFaint: 'rgba(0, 0, 0, 0.38)',
  Accent: '#7c3aed',
  AccentSoft: 'rgba(147, 51, 234, 0.12)',
  AccentText: '#ffffff',
  Success: '#16a34a',
  Warning: '#ca8a04',
  Danger: '#dc2626',
  Info: '#2563eb',
  Input: 'rgba(0, 0, 0, 0.04)',
  Tab: 'rgba(232, 232, 236, 0.96)',
  Sheet: '#f4f4f6',
  Track: 'rgba(0, 0, 0, 0.08)',
  Status: { ONLINE: '#16a34a', DEGRADED: '#ea580c', OFFLINE: '#dc2626', IDLE: '#5b636b' },
  Mode: { SHOW: '#16a34a', EDIT: '#ea580c' },
};

/** The Portal's page gradient (dark): two violet washes over near-black. */
export const DarkGradient =
  'radial-gradient(ellipse 1200px 600px at 0% 0%, rgba(76, 29, 149, 0.18), transparent 60%), radial-gradient(ellipse 1000px 500px at 100% 0%, rgba(162, 28, 175, 0.1), transparent 60%)';
export const LightGradient = 'linear-gradient(135deg, #e8e8ec, #ddd6fe 40%, #e8e8ec)';

export const ThemeContext = createContext<Palette>(Dark);

export function useTheme(): Palette {
  return useContext(ThemeContext);
}

/** The palette for the system's current appearance. */
export function useSystemPalette(): Palette {
  return useColorScheme() === 'light' ? Light : Dark;
}

/** A colour at a given opacity, for tinted badges and soft fills. `#rrggbb` only. */
export function Tint(hex: string, alpha: number): string {
  const Byte = Math.round(Math.max(0, Math.min(1, alpha)) * 255);
  return `${hex}${Byte.toString(16).padStart(2, '0')}`;
}

export const Spacing = {
  Tight: 4,
  Small: 8,
  Medium: 12,
  Large: 16,
  XLarge: 24,
  XXLarge: 32,
} as const;

export const Radius = { Small: 6, Medium: 10, Large: 16, Pill: 999 } as const;

export const FontSize = {
  Caption: 12,
  Small: 13,
  Body: 15,
  Title: 17,
  Heading: 22,
  Display: 28,
} as const;

// 44pt is Apple's minimum touch target and Android's is 48dp. Show work is done
// while moving, in the dark, so the floor is the larger of the two.
export const MinTouchTarget = 48;

/**
 * The width from which the Clients tab lays clients out as a grid of cards
 * rather than one list: the same 768 the ShowTrak Web UI switches at, so a
 * tablet reflows at the point an operator has already seen it reflow.
 */
export const WideBreakpoint = 768;
