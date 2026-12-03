// The pastel banner under the title, e.g. "🌙 Jordan's asleep. Tiptoe mode."

import { StyleSheet, Text, View } from 'react-native';

import type { Vibe } from '../../lib/suiteCopy';
import { fonts, radius, space, statusColors } from '../../theme';
import { statusIcons } from '../statusIcons';

export function VibeBanner({ vibe }: { vibe: Vibe }) {
  const c = statusColors[vibe.status];
  const Icon = statusIcons[vibe.status];

  return (
    <View style={[styles.banner, { backgroundColor: c.tagBg }]}>
      <Icon size={20} color={c.tagText} strokeWidth={2.2} />
      <Text style={[styles.text, { color: c.tagText }]}>{vibe.message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    alignSelf: 'flex-start', // only as wide as its text
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    minHeight: 40,
    paddingVertical: space.sm,
    paddingLeft: space.lg,
    paddingRight: space.lg + 2,
    borderRadius: radius.pill,
  },
  text: {
    fontFamily: fonts.bold,
    fontSize: 15,
    flexShrink: 1,
  },
});
