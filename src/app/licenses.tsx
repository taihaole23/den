// Settings → Open source: "open source."
//
// The map's credit, then every library that ships in den. Tap one to read its licence.
// The list is made by a script (scripts/make-licenses.mjs → src/lib/licensesList.ts):
// run it again after adding or updating a library.
//
// The rows are plain Pressables rather than <Row>: there are about a hundred, and each Row
// brings its own press animation, which is a lot to set up at once on a slower phone.
// See-through, like Settings → Profile (src/app/_layout.tsx).

import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { ChevronDown, ChevronUp } from 'lucide-react-native';

import { Group, ROW_INSET, Row, SectionLabel } from '../components/settings/SettingsList';
import { SubPage, enterAt } from '../components/settings/SubPage';
import { useToast } from '../components/Toast';
import { libraries, licenceTexts } from '../lib/licensesList';
import type { Library } from '../lib/licensesList';
import { openPage } from '../lib/support';
import { aboutCopy, licensesCopy as copy } from '../lib/supportCopy';
import { colors, fonts, motion, space, touchTarget, type } from '../theme';

const MAP_CREDIT_URL = 'https://www.openstreetmap.org/copyright';

export default function LicensesScreen() {
  const toast = useToast();
  const [open, setOpen] = useState<string | null>(null); // one at a time

  const openMapCredit = async () => {
    if (!(await openPage(MAP_CREDIT_URL))) toast.show(aboutCopy.cantOpen);
  };

  return (
    <SubPage title={copy.title} fallback="/settings" toast={toast.current}>
      <Animated.View entering={enterAt(60)}>
        <Text style={styles.intro}>{copy.intro(libraries.length)}</Text>
      </Animated.View>

      <Animated.View entering={enterAt(120)}>
        <SectionLabel>{copy.mapLabel}</SectionLabel>
        <Group>
          <Row title={copy.mapTitle} subtitle={copy.mapSubtitle} onPress={openMapCredit} />
        </Group>
      </Animated.View>

      <Animated.View entering={enterAt(180)}>
        <SectionLabel>{copy.librariesLabel}</SectionLabel>
        <Group>
          {libraries.map((library) => {
            const key = `${library.name}@${library.version}`;
            return (
              <LibraryRow
                key={key}
                library={library}
                open={open === key}
                onPress={() => setOpen((was) => (was === key ? null : key))}
              />
            );
          })}
        </Group>
      </Animated.View>
    </SubPage>
  );
}

function LibraryRow({ library, open, onPress }: { library: Library; open: boolean; onPress: () => void }) {
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <View>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`${library.name}, ${library.licence}`}
        aria-expanded={open}
      >
        <View style={styles.text}>
          <Text style={styles.name} numberOfLines={1}>
            {library.name}
          </Text>
          <Text style={styles.licence}>
            {library.version} · {library.licence}
          </Text>
        </View>
        <Chevron size={20} color={colors.textMuted} strokeWidth={2.2} />
      </Pressable>
      {open && (
        <Animated.View entering={FadeIn.duration(motion.normal)}>
          <Text style={styles.licenceText} selectable>
            {licenceTexts[library.text]}
          </Text>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  intro: {
    ...type.body,
    color: colors.textMuted,
    marginHorizontal: space.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: touchTarget + space.lg,
    paddingVertical: space.md,
    paddingHorizontal: ROW_INSET,
  },
  pressed: {
    backgroundColor: colors.background,
  },
  text: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  licence: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textMuted,
  },
  licenceText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textMuted,
    paddingHorizontal: ROW_INSET,
    paddingBottom: space.lg,
  },
});
