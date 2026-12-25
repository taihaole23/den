// Settings → Profile → the camera badge: "your avatar."
//
//   - A search box: type "happy", "pizza", "lol"… (searchAvatarEmoji in src/lib/avatarEmoji.ts
//     looks in each emoji's name and Unicode's everyday words for it). While you search, the
//     grid shows only the matches, and the rows below are tucked away.
//   - "Take a photo" / "Choose a photo": hands over to the Profile page (onPhoto), which opens
//     the camera or photo picker and uploads the result (src/lib/avatarPhoto.ts).
//   - "Use my initial": back to your first letter (no emoji, no photo).
//   - A row of category buttons (😀 👋 🐻 …) that jump the grid to that group.
//   - Every avatar emoji (src/lib/avatarEmojiList.ts, about 1,100), in groups.
//     Yours is on your colour, so you can see how it'll look.
//
// A drag is not a tap: a finger (or mouse) that moves more than a few points between pressing
// and letting go picks nothing, so dragging the sheet down from an emoji doesn't choose it.
//
// Tapping one hands it to the Profile page (onPick), which saves it the usual way (shows at
// once, rolls back if the save fails), and the sheet slides away so you see the big avatar
// pop into its new look. A photo beats an emoji, so picking an emoji (or your initial)
// also takes your photo away.
//
// The grid is a FlatList: it only draws the rows near the screen, so 1,100 emoji open as
// fast as 50. It scrolls through the sheet's own scroll view, so dragging down from the top
// still closes the sheet.

import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { Ref } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import type { GestureResponderEvent, TextStyle } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { Camera, Check, ImageIcon, Search, X } from 'lucide-react-native';

import { Avatar } from '../Avatar';
import type { AvatarPerson } from '../Avatar';
import { PressableScale } from '../PressableScale';
import { Sheet, SheetScrollView } from '../Sheet';
import type { SheetHandle } from '../Sheet';
import { AVATAR_EMOJI_GROUPS, searchAvatarEmoji } from '../../lib/avatarEmoji';
import type { AvatarEmoji } from '../../lib/avatarEmoji';
import * as Haptics from '../../lib/haptics';
import { avatarColors, colors, fonts, radius, shadow, space, type } from '../../theme';

const SIDE = 20;
const MIN_CELL = 46; // each emoji's tap area is at least this wide (and as tall)
const HEADER_HEIGHT = 44; // a group's heading line
const EMOJI_SIZE = 30;
const TAP_SLOP = 10; // a press that moves further than this (points) is a drag, not a tap
// Web only: without this, Chrome still draws a white focus ring around the search box.
// ('none' isn't in React Native's style types, since phones have no such thing, hence the cast.)
const noFocusRing = { outlineStyle: 'none' } as unknown as TextStyle;

// One line of the grid: a group heading, or a row of emoji.
type Line =
  | { kind: 'heading'; key: string; title: string }
  | { kind: 'row'; key: string; emoji: AvatarEmoji[] };

// Turns groups of emoji into grid lines, and notes where each line starts (for jumping).
function layOut(groups: { title: string; emoji: AvatarEmoji[] }[], columns: number, cell: number) {
  const lines: Line[] = [];
  const offsets: number[] = [];
  const headingIndex: number[] = [];
  let y = 0;
  for (const group of groups) {
    headingIndex.push(lines.length);
    offsets.push(y);
    lines.push({ kind: 'heading', key: `h-${group.title}`, title: group.title });
    y += HEADER_HEIGHT;
    for (let i = 0; i < group.emoji.length; i += columns) {
      offsets.push(y);
      lines.push({ kind: 'row', key: `${group.title}-${i}`, emoji: group.emoji.slice(i, i + columns) });
      y += cell;
    }
  }
  return { lines, offsets, headingIndex };
}

// Each group's button in the jump row. Hand-picked (Unicode's first emoji in each group is
// often an odd one, like 👓 for objects); a group without a pick uses its first emoji.
const JUMP_EMOJI: Record<string, string> = {
  smileys: '😀',
  people: '👋',
  'animals & nature': '🐻',
  'food & drink': '🍕',
  'travel & places': '🚗',
  activities: '⚽',
  objects: '💡',
  symbols: '🔣',
};
const JUMPS = AVATAR_EMOJI_GROUPS.map((g) => ({ title: g.title, emoji: JUMP_EMOJI[g.title] ?? g.emoji[0][0] }));

type Props = {
  ref?: Ref<SheetHandle>;
  person: AvatarPerson; // me, as I look now (name, colour, current emoji and photo)
  onPick: (emoji: string | null) => void; // null = "Use my initial". Either way, no photo.
  onPhoto: (from: 'camera' | 'library') => void;
  onClosed: () => void;
};

export function AvatarSheet({ ref, person, onPick, onPhoto, onClosed }: Props) {
  const sheet = useRef<SheetHandle>(null);
  const list = useRef<FlatList<Line>>(null);
  const { width } = useWindowDimensions();
  useImperativeHandle(ref, () => ({ close: (then) => sheet.current?.close(then) }));

  // As many columns as fit with at least MIN_CELL each.
  const columns = Math.max(5, Math.floor((width - SIDE * 2) / MIN_CELL));
  const cell = (width - SIDE * 2) / columns;

  // ─── Searching ───
  const [query, setQuery] = useState('');
  const searching = query.trim().length > 0;
  const matches = useMemo(() => searchAvatarEmoji(query), [query]);

  // The grid: every group, or just the matches under one heading.
  const browse = useMemo(() => layOut(AVATAR_EMOJI_GROUPS, columns, cell), [columns, cell]);
  const found = useMemo(
    () => layOut(matches.length ? [{ title: `${matches.length} found`, emoji: matches }] : [], columns, cell),
    [matches, columns, cell]
  );
  const { lines, offsets, headingIndex } = searching ? found : browse;

  // A new search starts at the top of its results.
  useEffect(() => {
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [query]);

  const hasPhoto = !!person.photo;
  const pick = (emoji: string | null) => {
    if (emoji !== (person.emoji ?? null) || hasPhoto) onPick(emoji); // the same emoji still takes a photo away
    sheet.current?.close();
  };

  // The photo picker opens right away, while the sheet slides off. (Straight from the tap on
  // purpose: a browser only opens a file picker during a tap, not after an animation.)
  const photo = (from: 'camera' | 'library') => {
    onPhoto(from); // (ifTap already gave the tap its haptic)
    sheet.current?.close();
  };

  // ─── A drag is not a tap ───
  // Where the finger went down; a press that ends far from there picks nothing.
  const pressedAt = useRef<{ x: number; y: number } | null>(null);
  const onPressIn = useCallback((e: GestureResponderEvent) => {
    pressedAt.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
  }, []);
  const wasTap = useCallback((e: GestureResponderEvent) => {
    const start = pressedAt.current;
    if (!start) return true;
    return Math.abs(e.nativeEvent.pageX - start.x) < TAP_SLOP && Math.abs(e.nativeEvent.pageY - start.y) < TAP_SLOP;
  }, []);

  // The other buttons in the drag area: buzz and act on a real tap only (so haptic={false} on them).
  const ifTap = (e: GestureResponderEvent, act: () => void) => {
    if (!wasTap(e)) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    act();
  };

  // The emoji cells' tap, kept the same function between draws so rows on screen don't re-draw.
  const pickRef = useRef(pick);
  useEffect(() => {
    pickRef.current = pick;
  });
  const onCell = useCallback(
    (emoji: string, e: GestureResponderEvent) => {
      if (!wasTap(e)) return;
      Haptics.selectionAsync().catch(() => {});
      pickRef.current(emoji);
    },
    [wasTap]
  );

  const jumpTo = (group: number) => {
    list.current?.scrollToIndex({ index: headingIndex[group], animated: true });
  };

  const mine = person.emoji ?? null;
  const shownMine = hasPhoto ? null : mine; // which emoji gets the ✓ look: none while a photo covers it
  const tint = avatarColors[person.color].bg;

  // Open with my emoji in view (one line above it, so its group heading shows too).
  // Only read when the list first appears, so picking doesn't jump the grid around.
  // (Worked out once. Not passed while searching: it's a line of the full grid, not of the matches.)
  const [firstLine] = useState(() => {
    const at = mine ? browse.lines.findIndex((l) => l.kind === 'row' && l.emoji.some(([c]) => c === mine)) : -1;
    return Math.max(0, at - 1);
  });

  return (
    <Sheet ref={sheet} onClosed={onClosed} size="full">
      <View style={styles.topRow}>
        <PressableScale
          onPress={() => sheet.current?.close()}
          style={styles.closeButton}
          accessibilityRole="button"
          accessibilityLabel="Close"
        >
          <X size={24} color={colors.text} strokeWidth={2.2} />
        </PressableScale>
      </View>

      <View style={styles.head}>
        <Text style={styles.title}>your avatar.</Text>

        <View style={styles.search}>
          <Search size={20} color={colors.textMuted} strokeWidth={2.2} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            style={[styles.searchInput, noFocusRing]}
            placeholder='Search, like "happy" or "pizza"'
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Search emoji"
          />
          {searching && (
            <PressableScale
              onPress={() => setQuery('')}
              style={styles.clear}
              hitSlop={8} // a bigger tap area than it looks
              accessibilityRole="button"
              accessibilityLabel="Clear search"
            >
              <X size={16} color={colors.card} strokeWidth={2.8} />
            </PressableScale>
          )}
        </View>
      </View>

      {/* Tucked away while searching, so the matches get the room. */}
      {!searching && (
        <View style={styles.head}>
          <View style={styles.photoRow}>
            {/* (Each in a View: PressableScale styles its inside, so flex: 1 has to go on a wrapper.) */}
            <View style={styles.photoCell}>
              <PressableScale
                onPressIn={onPressIn}
                onPress={(e) => ifTap(e, () => photo('camera'))}
                haptic={false}
                style={styles.photoButton}
                accessibilityRole="button"
                accessibilityLabel="Take a photo"
              >
                <Camera size={22} color={colors.text} strokeWidth={2.2} />
                <Text style={styles.photoText}>Take a photo</Text>
              </PressableScale>
            </View>
            <View style={styles.photoCell}>
              <PressableScale
                onPressIn={onPressIn}
                onPress={(e) => ifTap(e, () => photo('library'))}
                haptic={false}
                style={styles.photoButton}
                accessibilityRole="button"
                accessibilityLabel="Choose a photo"
              >
                <ImageIcon size={22} color={colors.text} strokeWidth={2.2} />
                <Text style={styles.photoText}>Choose a photo</Text>
              </PressableScale>
            </View>
          </View>

          <PressableScale
            onPressIn={onPressIn}
            onPress={(e) => ifTap(e, () => pick(null))}
            haptic={false}
            style={styles.initialRow}
            accessibilityRole="button"
            accessibilityLabel="Use my initial"
            accessibilityState={{ selected: mine === null && !hasPhoto }}
          >
            <Avatar person={{ ...person, emoji: null, photo: null }} size={40} letterSize={17} />
            <Text style={styles.initialText}>Use my initial</Text>
            {mine === null && !hasPhoto && <Check size={22} color={colors.text} strokeWidth={2.6} />}
          </PressableScale>

          {/* Jump to a group. Scrolls sideways if it doesn't fit. */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.jumps}>
            {JUMPS.map((j, i) => (
              <PressableScale
                key={j.title}
                onPressIn={onPressIn}
                onPress={(e) => ifTap(e, () => jumpTo(i))}
                haptic={false}
                style={styles.jump}
                accessibilityRole="button"
                accessibilityLabel={`Jump to ${j.title}`}
              >
                <Text style={styles.jumpEmoji} allowFontScaling={false}>
                  {j.emoji}
                </Text>
              </PressableScale>
            ))}
          </ScrollView>
        </View>
      )}

      <FlatList
        ref={list}
        data={lines}
        keyExtractor={(line) => line.key}
        extraData={shownMine}
        renderItem={({ item }) =>
          item.kind === 'heading' ? (
            <Text style={styles.heading} accessibilityRole="header">
              {item.title}
            </Text>
          ) : (
            <EmojiRow emoji={item.emoji} cell={cell} mine={shownMine} tint={tint} onPressIn={onPressIn} onPick={onCell} />
          )
        }
        getItemLayout={(_, index) => ({
          length: (offsets[index + 1] ?? offsets[index] + cell) - offsets[index],
          offset: offsets[index],
          index,
        })}
        renderScrollComponent={(props) => <SheetScrollView {...props} />}
        initialNumToRender={14}
        initialScrollIndex={searching ? undefined : firstLine}
        keyboardShouldPersistTaps="handled" // an emoji works on the first tap, keyboard up or not
        keyboardDismissMode="on-drag"
        ListEmptyComponent={
          searching ? <Text style={styles.empty}>Nothing for “{query.trim()}”. Try another word?</Text> : undefined
        }
        style={styles.grid}
        contentContainerStyle={styles.gridContent}
        showsVerticalScrollIndicator={false}
      />
    </Sheet>
  );
}

type RowProps = {
  emoji: AvatarEmoji[];
  cell: number;
  mine: string | null;
  tint: string;
  onPressIn: (e: GestureResponderEvent) => void;
  onPick: (emoji: string, e: GestureResponderEvent) => void;
};

// One row of emoji. memo: scrolling doesn't re-draw the rows already on screen.
// (Plain Pressables, not PressableScale: hundreds of animated buttons would be slow to open.)
const EmojiRow = memo(function EmojiRow({ emoji, cell, mine, tint, onPressIn, onPick }: RowProps) {
  return (
    <View style={styles.row}>
      {emoji.map(([char, name]) => {
        const selected = char === mine;
        return (
          <Pressable
            key={char}
            onPressIn={onPressIn}
            onPress={(e) => onPick(char, e)}
            style={({ pressed }) => [
              styles.cell,
              { width: cell, height: cell },
              pressed && styles.cellPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={name}
            accessibilityState={{ selected }}
          >
            <View style={[styles.bubble, { width: cell - 4, height: cell - 4 }, selected && { backgroundColor: tint }]}>
              <Text style={styles.emoji} allowFontScaling={false}>
                {char}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  topRow: {
    paddingHorizontal: SIDE,
    alignItems: 'flex-end',
    marginTop: -space.xs, // tuck up next to the grabber
  },
  closeButton: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.card,
  },
  head: {
    paddingHorizontal: SIDE,
    gap: space.lg,
    paddingBottom: space.sm,
  },
  title: {
    ...type.title,
    textAlign: 'center',
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: 52,
    paddingLeft: space.lg,
    paddingRight: space.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  searchInput: {
    flex: 1,
    height: '100%',
    outlineWidth: 0, // web: the white pill already shows where you're typing (same as the List tab)
    outlineColor: 'transparent',
    fontFamily: fonts.medium,
    fontSize: 16,
    color: colors.text,
  },
  clear: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    paddingTop: space.xl,
    textAlign: 'center',
    fontFamily: fonts.medium,
    fontSize: 16,
    color: colors.textMuted,
  },
  photoRow: {
    flexDirection: 'row',
    gap: space.md,
  },
  photoCell: {
    flex: 1,
  },
  photoButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    minHeight: 56,
    paddingHorizontal: space.md,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  photoText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  initialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 60,
    paddingHorizontal: space.lg,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  initialText: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.text,
  },
  jumps: {
    gap: space.sm,
  },
  jump: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.subtleFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  jumpEmoji: {
    fontSize: 22,
    lineHeight: 28,
  },
  grid: {
    flex: 1,
  },
  gridContent: {
    paddingHorizontal: SIDE,
    paddingBottom: space.xxl,
  },
  heading: {
    height: HEADER_HEIGHT,
    paddingTop: space.lg,
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textMuted,
    marginLeft: 2,
  },
  row: {
    flexDirection: 'row',
  },
  cell: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellPressed: {
    transform: [{ scale: 0.88 }],
  },
  bubble: {
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: {
    fontSize: EMOJI_SIZE,
    lineHeight: EMOJI_SIZE * 1.25,
    textAlign: 'center',
  },
});
