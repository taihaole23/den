// List: "shared list." — what the suite needs from the store.
// The items are real (Supabase `shopping_items`) and live in shared state
// (src/state/ShoppingList.tsx), so other screens can add to the list too.
// "Added by" tags use the real people in the suite (useSuite().members).
// Roommates' changes arrive live (src/state/LiveUpdates.tsx): new items drop in with a
// soft glow, and items they check off tick and glide down just like mine.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComponentRef, ReactNode } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeInUp,
  FadeOut,
  LinearTransition,
} from 'react-native-reanimated';
import { ScrollView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Plus, Refrigerator } from 'lucide-react-native';

import { useIslandClearance } from '../../components/IslandTabBar';
import { ListItemRow } from '../../components/list/ListItemRow';
import { PressableScale } from '../../components/PressableScale';
import { SuiteNoteCard } from '../../components/home/SuiteNoteCard';
import { Toast } from '../../components/Toast';
import { listCopy } from '../../lib/listCopy';
import { useMyProfile } from '../../state/MyStatus';
import { useSession } from '../../state/Session';
import { useShoppingList } from '../../state/ShoppingList';
import { useSuite } from '../../state/Suite';
import type { AvatarColorKey } from '../../theme';
import { colors, fonts, motion, radius, shadow, space, statusColors, type } from '../../theme';

const SCREEN_PADDING = 20;
const ROW_STAGGER = 45; // ms between rows when the screen opens
const ROWS_START = 120; // rows start once the title and input are mostly in
const INTRO = 700; // ms: after this, new rows "drop in" instead of staggering
const FOCUS_DELAY = 350; // ms before focusing the input when arriving from the + menu

// Curves written as Easing.bezier: on web, layout animations only understand
// bezier curves (Easing.out(Easing.cubic) etc. quietly turn into linear there).
const easeInOutCubic = Easing.bezier(0.65, 0, 0.35, 1);
const easeOutCubic = Easing.bezier(0.33, 1, 0.68, 1);

// When anything moves (checked, deleted, added), the other rows glide to
// their new spots instead of jumping.
const glide = LinearTransition.duration(motion.slow).easing(easeInOutCubic);
// Opening the screen: fade + slide up, one after another.
const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);
// A brand-new item: fades in dropping down from just above.
const dropIn = FadeInUp.duration(motion.normal).easing(easeOutCubic);

export default function ListScreen() {
  const insets = useSafeAreaInsets();
  const islandClearance = useIslandClearance();
  const { deleteItem, restoreItem, toast } = useShoppingList();

  // Tabs are built once at startup, so "slide in when the screen opens"
  // would only ever play off-screen. Bumping this each time the tab comes
  // into view rebuilds the content (via `key`), and its entrance plays again.
  // (No need to fetch here: roommates' changes arrive by themselves.)
  const [visit, setVisit] = useState(0);
  useFocusEffect(
    useCallback(() => {
      setVisit((n) => n + 1);
    }, []),
  );

  const handleDelete = (id: string) => {
    const deleted = deleteItem(id);
    if (!deleted) return;
    toast.show(listCopy.deleted(deleted.name), {
      action: { label: listCopy.undo, onPress: () => restoreItem(deleted) },
    });
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        keyboardShouldPersistTaps="handled" // tapping + with the keyboard up still adds
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + space.xxl, paddingBottom: islandClearance + space.xxl },
        ]}
      >
        <ListContent key={visit} onDelete={handleDelete} />
      </ScrollView>

      <Toast toast={toast.current} bottom={islandClearance + space.sm} onDismiss={toast.hide} />
    </View>
  );
}

// ─── Everything that scrolls ─────────────────────────────────────────────────
function ListContent({ onDelete }: { onDelete: (id: string) => void }) {
  const { items, loaded, loadFailed, addItem, toggleItem, consumeInputFocus, fresh, checkingFromAfar } =
    useShoppingList();
  const { me } = useMyProfile();
  const { userId } = useSession();
  const { members } = useSuite();
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);

  // While the screen's opening animation plays, rows stagger in. Afterwards,
  // a row that appears (a new item, or one put back with Undo) drops in.
  const [introDone, setIntroDone] = useState(false);
  useEffect(() => {
    // Came here from Home's "Add to the list"? Pop the keyboard up, once the
    // + menu has finished closing (on web its Modal holds on to focus until then).
    const focusTimer = consumeInputFocus()
      ? setTimeout(() => inputRef.current?.focus(), FOCUS_DELAY)
      : undefined;
    const introTimer = setTimeout(() => setIntroDone(true), INTRO);
    return () => {
      clearTimeout(focusTimer);
      clearTimeout(introTimer);
    };
  }, [consumeInputFocus]);

  const add = () => {
    if (!text.trim()) {
      inputRef.current?.focus(); // nothing typed yet: help them start
      return;
    }
    addItem(text);
    setText('');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  // Who added it: my own items say "You" (in my colour). Someone who's left the suite
  // (or deleted their account) is just "Someone", in grey.
  const personFor = (id: string | null): { name: string; color: AvatarColorKey } => {
    if (id && id === userId) return { name: 'You', color: me.color };
    const member = members?.find((m) => m.id === id);
    return member ? { name: member.name, color: member.color } : { name: listCopy.someone, color: 'grey' };
  };

  const need = items.filter((i) => !i.done);
  const got = items.filter((i) => i.done);
  const rowEnter = (slot: number) => (introDone ? dropIn : enter(ROWS_START + slot * ROW_STAGGER));

  // One flat list of rows, headings included. An item that moves from Need to
  // Got it stays the same row (same key, same parent), so it can glide there.
  const rows: ReactNode[] = [];
  const pushRow = (key: string, node: ReactNode, slot: number, style?: object) => {
    rows.push(
      <Animated.View key={key} layout={glide} entering={rowEnter(slot)} style={style}>
        {node}
      </Animated.View>,
    );
  };

  pushRow(
    'need-heading',
    <>
      <Text style={styles.sectionTitle}>Need</Text>
      {loaded && (
        <Text style={styles.count}>
          {need.length} {need.length === 1 ? 'item' : 'items'}
        </Text>
      )}
    </>,
    0,
    styles.sectionHeader,
  );

  if (!loaded && loadFailed) {
    // Nothing saved on this phone yet, and the database can't be reached.
    rows.push(
      <Animated.View key="offline" layout={glide} entering={enter(ROWS_START + ROW_STAGGER)}>
        <SuiteNoteCard title={listCopy.offlineTitle} line={listCopy.offlineLine} />
      </Animated.View>,
    );
  } else if (loaded && need.length === 0) {
    rows.push(
      <Animated.View
        key="empty"
        layout={glide}
        entering={introDone ? FadeIn.duration(motion.slow) : enter(ROWS_START + ROW_STAGGER)}
        exiting={FadeOut.duration(motion.fast)}
      >
        <EmptyNeed />
      </Animated.View>,
    );
  }

  let slot = 1;
  for (const item of need) {
    pushRow(
      item.id,
      <ListItemRow
        item={item}
        person={personFor(item.addedBy)}
        onToggle={toggleItem}
        onDelete={onDelete}
        highlight={fresh.has(item.id)}
        checkingFromAfar={checkingFromAfar.has(item.id)}
      />,
      slot++,
    );
  }

  if (got.length > 0) {
    pushRow('got-heading', <Text style={styles.gotTitle}>Got it</Text>, slot++, styles.gotHeader);
  }
  for (const item of got) {
    pushRow(
      item.id,
      <ListItemRow
        item={item}
        person={personFor(item.addedBy)}
        onToggle={toggleItem}
        onDelete={onDelete}
        highlight={fresh.has(item.id)}
        checkingFromAfar={checkingFromAfar.has(item.id)}
      />,
      slot++,
    );
  }

  return (
    <>
      <Animated.View entering={enter(0)} style={styles.header}>
        <Text style={type.title}>shared list.</Text>
        <Text style={styles.subtitle}>Whoever&apos;s at the store, grab these</Text>
      </Animated.View>

      <Animated.View entering={enter(60)} style={styles.addRow}>
        <TextInput
          ref={inputRef}
          value={text}
          onChangeText={setText}
          onSubmitEditing={add}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          submitBehavior="submit" // keep the keyboard up to add the next thing
          returnKeyType="done"
          placeholder="We're out of…"
          placeholderTextColor={colors.textMuted}
          maxLength={60}
          autoCapitalize="sentences"
          accessibilityLabel="New item"
          style={[styles.input, focused && styles.inputFocused]}
        />
        <PressableScale
          onPress={add}
          haptic={false} // add() buzzes once the item is really added
          style={styles.addButton}
          accessibilityRole="button"
          accessibilityLabel="Add to the list"
        >
          <Plus size={26} color={colors.onPrimary} strokeWidth={2.4} />
        </PressableScale>
      </Animated.View>

      <View style={styles.list}>{rows}</View>
    </>
  );
}

// ─── Nothing left to buy ─────────────────────────────────────────────────────
function EmptyNeed() {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Refrigerator size={22} color={statusColors.home.tagText} strokeWidth={2.2} />
      </View>
      <View style={styles.emptyText}>
        <Text style={styles.emptyTitle}>fridge is fully stocked.</Text>
        <Text style={styles.emptyNote}>for now.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    paddingHorizontal: SCREEN_PADDING,
    gap: space.xl,
  },
  header: {
    gap: space.sm,
    paddingTop: space.xs,
  },
  subtitle: {
    fontFamily: fonts.semiBold,
    fontSize: 16,
    color: colors.textMuted,
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  input: {
    flex: 1,
    height: 54,
    paddingHorizontal: space.xl,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: 'transparent',
    backgroundColor: colors.card,
    fontFamily: fonts.semiBold,
    fontSize: 17,
    color: colors.text,
    outlineWidth: 0, // web: we draw our own focus ring (below) instead of the browser's
    outlineColor: 'transparent',
    ...shadow.card,
  },
  inputFocused: {
    borderColor: colors.hairline,
  },
  addButton: {
    width: 54,
    height: 54,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.floating,
  },
  list: {
    gap: space.sm + 2,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: space.xs,
  },
  sectionTitle: {
    ...type.heading,
    fontFamily: fonts.extraBold,
    fontSize: 22,
  },
  count: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.textMuted,
  },
  gotHeader: {
    marginTop: space.lg,
  },
  gotTitle: {
    ...type.heading,
    fontFamily: fonts.extraBold,
    fontSize: 22,
    color: colors.textMuted,
  },
  empty: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md + 2,
    paddingVertical: space.lg,
    paddingHorizontal: space.lg,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  emptyIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: statusColors.home.tagBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    flex: 1,
  },
  emptyTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    lineHeight: 22,
    color: colors.text,
  },
  emptyNote: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 20,
    color: colors.textMuted,
  },
});
