// Visual language.
//
// The workspace view mirrors the ShowTrak Web UI; the chrome around it stays
// native (see PLAN.md §8.8). An operator glancing between the desk and their
// phone should not have to re-learn where anything is — so the values below are
// taken from the Web UI's stylesheet rather than invented, and the ones that
// came from there are marked with their source.
//
// The STATUS colours are NOT defined here. They come from the SDK, which mirrors
// the exact rgba() values the desktop paints its tiles with. A second palette
// here would drift the first time either side changed a shade.

/**
 * The background gradient — the Web UI's, verbatim.
 *
 * A deep indigo radial, and the single most recognisable thing about a ShowTrak
 * screen. Drawn with React Native's `experimental_backgroundImage`, which takes
 * CSS gradient syntax, rather than a gradient library: it means this is the
 * SAME declaration the stylesheet carries instead of an approximation, and it
 * needs no native module (one fewer thing to break a build, and one fewer
 * rebuild when a dependency is added late).
 *
 * `experimental_` is React Native's marker, not a statement about stability
 * here; if the prop is ever renamed, this one constant moves.
 */
export const BackgroundGradient = 'radial-gradient(circle at 50% 80%, #151232 0%, #0c091c 100%)';

export const Colours = {
  // Fallback for anything drawn before the gradient mounts, and the base the
  // gradient is layered over.
  Background: '#0c091c',

  // Web UI tiles and panels sit on translucent white over the gradient rather
  // than on opaque greys, which is what stops the page looking like a stack of
  // separate boxes. Reproduced with rgba rather than flattened hex so the
  // gradient still shows through.
  Surface: 'rgba(255, 255, 255, 0.06)',
  SurfaceRaised: 'rgba(255, 255, 255, 0.1)',
  SurfacePressed: 'rgba(255, 255, 255, 0.16)',
  Border: 'rgba(255, 255, 255, 0.12)',

  Text: '#ffffff',
  TextMuted: 'rgba(255, 255, 255, 0.66)',
  TextFaint: 'rgba(255, 255, 255, 0.38)',

  Accent: '#3498db',
  AccentText: '#ffffff',

  // The two states that must never be mistaken for each other at a glance:
  // SHOW mode (live, hands off) and a destructive action.
  Show: '#2ecc71',
  Edit: '#e67e22',
  Danger: '#e74c3c',
  Warning: '#ffc107',
} as const;

/**
 * Client tile geometry, from the Web UI's `--tile-*` custom properties.
 *
 * Fixed rather than stretchy on purpose: uniform tiles are scannable in a way
 * that ragged ones are not, and the desktop's tile is a known size the operator
 * has already learned. The phone widths are the desktop's, floored so two still
 * fit side by side on a narrow handset.
 */
export const Tile = {
  Width: 220, // --tile-expanded-width
  Height: 100, // --tile-expanded-height
  StatusHeight: 20, // --tile-status-height
  NameFontSize: 16, // --tile-name-font-size: 1rem
  HostnameFontSize: 11.5, // --tile-hostname-font-size: 0.72rem
} as const;

/** Width of the vertical group label bar. Web UI: `.GROUP_TITLE_CLICKABLE`. */
export const GroupLabelWidth = 30;

// 44pt is Apple's minimum touch target and Android's is 48dp. Show work is done
// while moving, in the dark, so the floor is the larger of the two. This is one
// of the places the phone deliberately overrides the desktop: a 220pt tile
// designed for a mouse is not the same object as one designed for a thumb.
export const MinTouchTarget = 48;

/**
 * The width below which the app uses the Web UI's MOBILE layout rather than its
 * desktop one — the same 768px the stylesheet's `@media` query uses.
 *
 * Matching the breakpoint matters more than the number itself: an operator who
 * has seen the Web UI on their phone has already learned that layout, and a
 * tablet that reflows at a different point to the browser on the same device is
 * a needless difference to explain.
 */
export const PhoneBreakpoint = 768;

/**
 * Compact row geometry, from the Web UI's `body.compact-mode` tile.
 *
 * The stylesheet uses 36px. This uses the app's touch-target floor instead: the
 * browser tile is a mouse target and this is a thumb target, and 36pt in the
 * dark at the side of a stage is the one place matching the desktop exactly
 * would be the wrong call.
 */
export const CompactRow = {
  Height: MinTouchTarget,
} as const;

export const Spacing = {
  Tight: 4,
  Small: 8,
  Medium: 12,
  Large: 16,
  XLarge: 24,
} as const;

export const Radius = {
  Small: 6,
  Medium: 10,
  Large: 18,
} as const;

export const FontSize = {
  Caption: 12,
  Body: 15,
  Title: 18,
  Heading: 22,
  Display: 30,
} as const;

/**
 * Overrides layered onto expo-router's DarkTheme.
 *
 * Supplying a theme is not optional dressing. The navigator paints its own card
 * background behind every screen, defaulting to a LIGHT grey — so making screen
 * content transparent to reveal the gradient just reveals that instead, giving
 * white text on near-white. The navigator has to be told the surface is dark and
 * see-through before anything below it is visible at all.
 *
 * Built by spreading expo-router's own DarkTheme rather than hand-writing the
 * whole object: as of SDK 56 expo-router no longer accepts a react-navigation
 * theme (it throws at bundle time), and its Theme shape carries font entries
 * that are tedious to restate and easy to get wrong.
 */
export const NavigationColours = {
  // Transparent so the gradient painted behind the navigator shows through.
  background: 'transparent',
  card: 'rgba(12, 9, 28, 0.92)',
  text: Colours.Text,
  border: Colours.Border,
  primary: Colours.Accent,
  notification: Colours.Danger,
} as const;
