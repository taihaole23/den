// The "( −   until [ 11 ] : [ 45 ] [pm]   + )" pill for picking an end time.
// Used by the ran-out card (dark, on black) and the Change status sheet's Custom (light).
//
//   <TimeStepper value={until} onChange={setUntil} tone="light" />
//
// − / + move it 15 minutes, never less than ~15 minutes from now or more than a day away.
// The hour and minute are little boxes you can type in (hour jumps to minutes by itself),
// and am/pm is a toggle. A typed time is never in the past: it's the next time that
// clock time comes round (see typedTime.ts). The time updates as you type.

import { useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Minus, Plus } from 'lucide-react-native';

import { daysAfter, ranOutCopy } from '../lib/statusCopy';
import { nextOccurrence, readTimeBoxes } from '../lib/typedTime';
import { colors, fonts, radius, touchTarget } from '../theme';
import { PressableScale } from './PressableScale';

const STEP_MIN = 15; // the − / + step
const START_MIN = 60; // a fresh picker starts about an hour from now
const SOONEST_MIN = 15; // can't pick less than this
const LATEST_MIN = 24 * 60; // or more than a day

const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000);

// Round up to the next quarter hour (11:05 → 11:15), so picked times look tidy.
function nextQuarter(date: Date): Date {
  const step = STEP_MIN * 60_000;
  return new Date(Math.ceil(date.getTime() / step) * step);
}

// Where a fresh picker starts. Pass the old end time to start there instead,
// as long as it's still a time you could pick.
export function startingTime(previous?: Date | null): Date {
  // (A typed time can be sooner than − allows, so "still ahead of us" is enough.)
  if (previous && previous.getTime() > Date.now() && previous <= minutesFromNow(LATEST_MIN)) return previous;
  return nextQuarter(minutesFromNow(START_MIN));
}

type Props = {
  value: Date;
  onChange: (next: Date) => void;
  tone: 'dark' | 'light'; // dark = on the black card, light = on the grey sheet
};

export function TimeStepper({ value, onChange, tone }: Props) {
  const soonest = nextQuarter(minutesFromNow(SOONEST_MIN));
  const latest = minutesFromNow(LATEST_MIN);
  const canLess = value.getTime() - STEP_MIN * 60_000 >= soonest.getTime();
  const canMore = value.getTime() + STEP_MIN * 60_000 <= latest.getTime();
  const nudge = (minutes: number) => onChange(new Date(value.getTime() + minutes * 60_000));

  const ink = tone === 'dark' ? colors.onPrimary : colors.text;
  const boxFill = tone === 'dark' ? 'rgba(255, 255, 255, 0.12)' : colors.subtleFill;

  // What the boxes show: the picked time, or what's being typed (null = not typing in that box).
  const [hourDraft, setHourDraft] = useState<string | null>(null);
  const [minuteDraft, setMinuteDraft] = useState<string | null>(null);
  const minuteBox = useRef<ComponentRef<typeof TextInput>>(null);

  const h24 = value.getHours();
  const half = h24 < 12 ? 'am' : 'pm';
  const hourNow = String(h24 % 12 === 0 ? 12 : h24 % 12);
  const minuteNow = String(value.getMinutes()).padStart(2, '0');
  const hourShown = hourDraft ?? hourNow;
  const minuteShown = minuteDraft ?? minuteNow;

  const digits = (text: string) => text.replace(/\D/g, '').slice(0, 2);

  // A box empties the moment you tap into it (or hop into it), ready to type. Leave it
  // empty and it goes back to what it was. (Not "select all on focus": on the web that
  // happens a moment later, and a quick key would hit a full box and be dropped.)
  const hopToMinutes = () => minuteBox.current?.focus();

  // Hour: update as you type, and hop to minutes once it can't be anything else:
  // two digits, or 3–9 (1 and 2 wait, they could become 11 or 21). Typing ":" hops too.
  const typeHour = (text: string) => {
    const hour = digits(text);
    setHourDraft(hour);
    const picked = readTimeBoxes(hour, minuteShown, half);
    if (picked) onChange(picked);
    const done = hour.length === 2 || (hour.length === 1 && Number(hour) >= 3) || /\D/.test(text);
    if (done) hopToMinutes();
  };
  // Minutes: update once both digits are in. (One digit counts when you leave the box: 5 → 05.)
  const typeMinute = (text: string) => {
    const minute = digits(text);
    setMinuteDraft(minute);
    const picked = minute.length === 2 ? readTimeBoxes(hourShown, minute, half) : null;
    if (picked) onChange(picked);
  };
  const leaveMinute = () => {
    if (minuteDraft?.length === 1) {
      const picked = readTimeBoxes(hourShown, minuteDraft.padStart(2, '0'), half);
      if (picked) onChange(picked);
    }
    setMinuteDraft(null); // anything unreadable just goes back to the picked time
  };
  const flipHalf = () => onChange(nextOccurrence((h24 + 12) % 24, value.getMinutes()));

  const box = [styles.box, { color: ink, backgroundColor: boxFill }];
  const faint = tone === 'dark' ? 'rgba(255, 255, 255, 0.35)' : colors.textMuted; // the old number, while a box is empty

  return (
    <View style={[styles.stepper, tone === 'dark' ? styles.dark : styles.light]}>
      <StepButton icon={Minus} label="15 minutes earlier" color={ink} enabled={canLess} onPress={() => nudge(-STEP_MIN)} />
      <View style={styles.middle}>
        {/* "until", or "tmrw" when the time is tomorrow (no room for the whole word here). */}
        <Text style={[styles.text, { color: ink }]}>{daysAfter(value) > 0 ? ranOutCopy.untilTomorrow : 'until'}</Text>
        <TextInput
          value={hourShown}
          onChangeText={typeHour}
          onFocus={() => setHourDraft('')}
          onBlur={() => setHourDraft(null)}
          onSubmitEditing={hopToMinutes}
          inputMode="numeric"
          maxLength={2}
          placeholder={hourNow}
          placeholderTextColor={faint}
          accessibilityLabel="Hour"
          style={box}
        />
        <Text style={[styles.text, styles.colon, { color: ink }]}>:</Text>
        <TextInput
          ref={minuteBox}
          value={minuteShown}
          onChangeText={typeMinute}
          onFocus={() => setMinuteDraft('')}
          onBlur={leaveMinute}
          inputMode="numeric"
          returnKeyType="done"
          maxLength={2}
          placeholder={minuteNow}
          placeholderTextColor={faint}
          accessibilityLabel="Minutes"
          style={box}
        />
        <PressableScale
          onPress={flipHalf}
          style={[styles.half, { backgroundColor: boxFill }]}
          accessibilityRole="button"
          accessibilityLabel={`${half}, tap for ${half === 'am' ? 'pm' : 'am'}`}
        >
          <Text style={[styles.halfText, { color: ink }]}>{half}</Text>
        </PressableScale>
      </View>
      <StepButton icon={Plus} label="15 minutes later" color={ink} enabled={canMore} onPress={() => nudge(STEP_MIN)} />
    </View>
  );
}

function StepButton({
  icon: Icon,
  label,
  color,
  enabled,
  onPress,
}: {
  icon: typeof Minus;
  label: string;
  color: string;
  enabled: boolean;
  onPress: () => void;
}) {
  return (
    <PressableScale
      onPress={onPress}
      disabled={!enabled}
      style={[styles.stepButton, !enabled && styles.stepDisabled]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !enabled }}
    >
      <Icon size={20} color={color} strokeWidth={2.4} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  stepper: {
    flex: 1,
    height: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.pill,
  },
  dark: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)', // a soft lift off the black card
  },
  light: {
    backgroundColor: colors.card,
  },
  stepButton: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDisabled: {
    opacity: 0.3,
  },
  // "until [ 11 ] : [ 45 ] [pm]", centred between − and +.
  middle: {
    flex: 1,
    height: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    fontFamily: fonts.bold,
    fontSize: 16,
    marginRight: 6,
  },
  colon: {
    marginHorizontal: 3,
  },
  box: {
    width: 34,
    height: 32,
    borderRadius: 10,
    padding: 0,
    textAlign: 'center',
    fontFamily: fonts.bold,
    fontSize: 16,
    outlineWidth: 0, // web: no browser focus ring; the fill shows it's a box
    outlineColor: 'transparent',
  },
  half: {
    height: 32,
    minWidth: 38,
    marginLeft: 6,
    paddingHorizontal: 8,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  halfText: {
    fontFamily: fonts.bold,
    fontSize: 15,
  },
});
