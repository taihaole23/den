// The black card showing MY status, with a white "Change" pill.
//
//   ┌────────────────────────────────────────┐
//   │ (📖)  Maya, you're                      │
//   │   (M) studying              [ Change ] │
//   │       until 11:00 pm                    │
//   └────────────────────────────────────────┘
//
// (M) is my avatar: my initial in the colour I picked during onboarding,
// tucked onto the corner of the status circle.
//
// When my status changes, the circle fades to the new colour and the words
// swap with a little fade instead of snapping.
//
// Never set a status? Grey circle with a dashed ring: "Maya, what's up? / no status yet".
//
// Status ran out? The card becomes "still studying?" with "keep going for" buttons
// (RanOutContent.tsx). Switching between the two never snaps: the old content fades out,
// the card's height glides to fit (AutoHeight), and the new content fades in.

import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { CircleDashed } from 'lucide-react-native';

import type { Person } from '../../data/mock';
import { noStatusCopy, statusPhrases } from '../../lib/statusCopy';
import type { StatusView } from '../../lib/statusCopy';
import { avatarColors, colors, fonts, motion, radius, shadow, space, statusColors, touchTarget } from '../../theme';
import { AutoHeight } from '../AutoHeight';
import { PressableScale } from '../PressableScale';
import { statusIcons } from '../statusIcons';
import { SwapText } from '../SwapText';
import { RanOutContent } from './RanOutContent';

type Props = {
  me: Person; // name + colour
  view: StatusView; // my status, and what it means right now
  onChange: () => void; // opens the Change status sheet
  onExtend: (until: Date) => void; // "keep going for…"
};

type Mode = 'normal' | 'ranOut';
const modeOf = (view: StatusView): Mode => (view.kind === 'expired' ? 'ranOut' : 'normal');

export function MyStatusCard({ me, view, onChange, onExtend }: Props) {
  // What the card is drawing. It trails `view` while the old content fades out,
  // so the outgoing words don't change mid-fade.
  const [shownView, setShownView] = useState(view);
  const mode = modeOf(view);
  const shownMode = modeOf(shownView);
  const drawn = mode === shownMode ? view : shownView;

  const opacity = useSharedValue(1);
  const latestView = useRef(view);
  const swapping = useRef(false);
  useEffect(() => {
    latestView.current = view;
  });

  useEffect(() => {
    if (mode === shownMode || swapping.current) return;
    swapping.current = true;

    const swapAndShow = () => {
      swapping.current = false;
      setShownView(latestView.current); // the card's height glides to fit this
      opacity.set(withTiming(1, { duration: motion.normal, easing: Easing.out(Easing.cubic) }));
    };

    // Fade the old content out first. Once it's gone, swap and fade the new one in.
    opacity.set(
      withTiming(0, { duration: motion.fast, easing: Easing.in(Easing.quad) }, (finished) => {
        if (finished) scheduleOnRN(swapAndShow);
      }),
    );
  }, [mode, shownMode, opacity]);

  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <View style={styles.card}>
      <AutoHeight style={styles.clip} contentStyle={styles.padding}>
        <Animated.View style={fade}>
          {drawn.kind === 'expired' ? (
            <RanOutContent
              statusKey={drawn.key}
              endedAt={drawn.endedAt}
              onExtend={onExtend}
              onSomethingElse={onChange}
            />
          ) : (
            <NormalContent me={me} view={drawn} onChange={onChange} />
          )}
        </Animated.View>
      </AutoHeight>
    </View>
  );
}

// The everyday card: "(icon) Maya, you're / studying / until 11:00 pm  [Change]".
function NormalContent({ me, view, onChange }: { me: Person; view: StatusView; onChange: () => void }) {
  const none = view.kind === 'none';
  const c = statusColors[none ? 'out' : view.key];
  const Icon = none ? CircleDashed : statusIcons[view.key];
  const lead = none ? noStatusCopy.lead(me.name) : `${me.name}, ${statusPhrases[view.key].you}`;
  const word = none ? noStatusCopy.word : statusPhrases[view.key].word;
  const line = none ? noStatusCopy.line : view.line;
  const avatar = avatarColors[me.color];
  const initial = Array.from(me.name)[0]?.toUpperCase() ?? '?'; // Array.from keeps emoji whole

  return (
    <View style={styles.row}>
      {/* A CSS-style transition (Reanimated 4): the colour fades whenever it changes. */}
      <Animated.View
        style={[
          styles.iconCircle,
          { backgroundColor: c.tagBg, transitionProperty: 'backgroundColor', transitionDuration: 250 },
        ]}
      >
        <Icon size={26} color={c.tagText} strokeWidth={2.2} />

        <Animated.View
          style={[
            styles.avatar,
            { backgroundColor: avatar.bg, transitionProperty: 'backgroundColor', transitionDuration: 250 },
          ]}
          accessible
          accessibilityLabel={`${me.name}, your avatar`}
        >
          <Text style={[styles.avatarText, { color: avatar.text }]}>{initial}</Text>
        </Animated.View>
      </Animated.View>

      <View style={styles.text}>
        <SwapText style={styles.small} numberOfLines={1}>{lead}</SwapText>
        <SwapText style={styles.status} numberOfLines={1}>{word}</SwapText>
        <SwapText style={styles.small} numberOfLines={1}>{line}</SwapText>
      </View>

      <PressableScale
        onPress={onChange}
        style={styles.changeButton}
        accessibilityRole="button"
        accessibilityLabel="Change your status"
      >
        <Text style={styles.changeText}>Change</Text>
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  // The shadow sits on the outside; the inside clips, so content never pokes out
  // while the height glides (clipping the same box would clip the shadow on iOS).
  card: {
    borderRadius: radius.cardLg,
    backgroundColor: colors.primary,
    ...shadow.floating,
  },
  clip: {
    borderRadius: radius.cardLg,
  },
  padding: {
    padding: space.lg + 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
  },
  iconCircle: {
    width: 54,
    height: 54,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 26,
    height: 26,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.primary, // same as the card, so it looks cut out
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: fonts.extraBold,
    fontSize: 12,
    lineHeight: 15,
  },
  text: {
    flex: 1,
  },
  small: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.55)', // muted text, but readable on black
  },
  status: {
    fontFamily: fonts.extraBold,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.5,
    color: colors.onPrimary,
  },
  changeButton: {
    height: touchTarget,
    paddingHorizontal: space.lg + 2,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  changeText: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
});
