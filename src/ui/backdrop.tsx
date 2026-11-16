// The app background: the Portal's violet washes over near-black, or its soft
// lavender sweep in light mode.
//
// One component rather than a style each screen remembers to apply: every
// surface above it is translucent, so a screen that forgot the backdrop would
// render its text over whatever the navigator painted.

import { StyleSheet, View, type ViewStyle } from 'react-native';

import { DarkGradient, LightGradient, useTheme } from './theme';

export function Backdrop() {
  const T = useTheme();
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          // Solid base under the gradient, so the screen is never momentarily
          // blank on a platform or version where the gradient does not paint.
          backgroundColor: T.Background,
          experimental_backgroundImage: T.scheme === 'dark' ? DarkGradient : LightGradient,
        } as ViewStyle,
      ]}
    />
  );
}
