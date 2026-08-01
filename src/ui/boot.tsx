// The boot screen.
//
// The native splash covers the app until React is mounted, but not until the app
// is READY — history has to come back from storage and discovery has to be given
// a moment to answer before the first screen means anything. Handing over at
// mount would show an empty server list that fills in a second later, which
// reads as "no servers found" at exactly the moment the operator is deciding
// whether this thing works.
//
// So the native splash hands over to this, which is the same image and the same
// background, and this hands over when there is something to show.

import { Image, StyleSheet, Text, View } from 'react-native';

import { Backdrop } from './backdrop';
import { Colours, FontSize, Spacing } from './theme';

export function BootScreen({ message }: { message?: string }) {
  return (
    <View style={Styles.Root}>
      <Backdrop />
      <View style={Styles.Content}>
        <Image
          source={require('../../assets/icon.png')}
          style={Styles.Logo}
          accessibilityIgnoresInvertColors
        />
        <Text style={Styles.Wordmark}>ShowTrak Remote</Text>
        {message ? <Text style={Styles.Message}>{message}</Text> : null}
      </View>
    </View>
  );
}

const Styles = StyleSheet.create({
  Root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colours.Background,
  },
  Content: {
    alignItems: 'center',
    gap: Spacing.Medium,
  },
  Logo: {
    width: 108,
    height: 108,
    borderRadius: 24,
  },
  Wordmark: {
    color: Colours.Text,
    fontSize: FontSize.Title,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  Message: {
    color: Colours.TextMuted,
    fontSize: FontSize.Caption,
  },
});
