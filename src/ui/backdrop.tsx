// The app background.
//
// One component rather than a style each screen remembers to apply: every
// surface above it is translucent, so a screen that forgot the backdrop would
// render its text over whatever the navigator painted — which, before this
// existed, was a light grey that made white text invisible.

import { StyleSheet, View } from 'react-native';

import { BackgroundGradient, Colours } from './theme';

export function Backdrop() {
  return <View style={Styles.Backdrop} pointerEvents="none" />;
}

const Styles = StyleSheet.create({
  Backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    // Solid base under the gradient, so the screen is never momentarily white
    // on a platform or version where the gradient does not paint.
    backgroundColor: Colours.Background,
    experimental_backgroundImage: BackgroundGradient,
  },
});
