// The map, on phones: a stand-in for now.
//
// The browser version lives in DenMap.web.tsx. The phone version needs
// @maplibre/maplibre-react-native, which has native code, so it waits for the
// development build (Map step 6). Until then the phone shows this calm grey
// space; the header, avatar row and card still draw on top of it.

import { StyleSheet, Text, View } from 'react-native';

import { colors, radius, shadow, space, type } from '../../theme';
import type { DenMapProps } from './types';

export function DenMap(_props: DenMapProps) {
  return (
    <View style={styles.map}>
      <View style={styles.card}>
        <Text style={[type.body, styles.muted]}>The map lands on phones with the den. app build. Try it in the browser for now.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  map: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.background,
    justifyContent: 'center',
    padding: space.xl,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: space.xl,
    ...shadow.card,
  },
  muted: {
    color: colors.textMuted,
    textAlign: 'center',
  },
});
