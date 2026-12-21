// Profile → Calendar: "your calendar." Choose what your suite sees of your week.
// (Also opened from my own roommate page's "Connect calendar".)
//
// Top to bottom:
//   - A card, depending on where things stand:
//       not connected  → "Bring your week in." + black "Connect calendar" (asks Android for
//                        calendar access, then lists the phone's calendars, all Not shared)
//       said no        → "den. can't see your calendar." + "Open settings"
//       website        → "Connect from your phone." (there's no phone calendar to read here)
//   - calendars: one row per phone calendar with how it's shared. Tap → ModeSheet (Not shared /
//     titles / "Busy" / team, each with an example of what roommates see). Picking one saves it
//     (calendar_sources) and imports straight away, so the change shows at once.
//   - Import updates: check the phone calendar now (den. also does it by itself when opened).
//   - Hold to reset calendar: forget every den. edit and import fresh.
//
// Previewing and editing my week isn't here: the preview is at the bottom of Home, and tapping
// an event in my detailed week (src/app/week/[id].tsx) → Edit opens EventSheet.
//
// Coming back from the phone's settings re-checks the permission (AppState), so allowing
// Calendar there turns the "can't see" card into the calendar list by itself.
//
// The logic lives in src/lib/calendar/ (sync.ts imports); the words in
// src/lib/calendarCopy.ts.

import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Redirect, useFocusEffect } from 'expo-router';
import * as Linking from 'expo-linking';
import { CalendarDays, CalendarOff, Smartphone } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { CalendarSourceRow } from '../components/calendar/CalendarSourceRow';
import { ModeSheet } from '../components/calendar/ModeSheet';
import { HoldToConfirmRow } from '../components/HoldToConfirmRow';
import { PressableScale } from '../components/PressableScale';
import { Group, Row, SectionLabel } from '../components/settings/SettingsList';
import { SubPage, enterAt } from '../components/settings/SubPage';
import type { SheetHandle } from '../components/Sheet';
import { useToast } from '../components/Toast';
import { askCalendarPermission, hasCalendarPermission, listPhoneCalendars } from '../lib/calendar/device';
import { loadEvents } from '../lib/calendar/events';
import type { SourceSetting } from '../lib/calendar/merge';
import { addSources, importNow, loadSources, resetCalendar, setSourceMode } from '../lib/calendar/sync';
import type { CalendarEventRow, CalendarMode } from '../lib/calendar/types';
import { calendarCopy as copy, importToast } from '../lib/calendarCopy';
import * as Haptics from '../lib/haptics';
import { IS_WEB } from '../lib/webMotion';
import { useSession } from '../state/Session';
import { colors, fonts, motion, radius, shadow, space, touchTarget, type } from '../theme';

// Where things stand with the phone's calendar.
//   checking → finding out; granted → allowed; ask → not allowed yet (or taken back);
//   denied → said no just now; web → the website, nothing to read.
type Access = 'checking' | 'granted' | 'ask' | 'denied' | 'web';

export default function CalendarScreen() {
  const { userId } = useSession();
  if (!userId) return <Redirect href="/" />; // signed out (say, an old browser tab)
  return <CalendarPage userId={userId} />;
}

function CalendarPage({ userId }: { userId: string }) {
  const toast = useToast();
  const showToast = toast.show; // stable, unlike the toast object

  const [access, setAccess] = useState<Access>(IS_WEB ? 'web' : 'checking');
  const [sources, setSources] = useState<SourceSetting[] | null>(null);
  const [phoneKeys, setPhoneKeys] = useState<Set<string> | null>(null); // calendars on this phone
  const [events, setEvents] = useState<CalendarEventRow[] | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [importing, setImporting] = useState(false);

  // The open sheet, if any (kept until it has slid away).
  const [modeFor, setModeFor] = useState<SourceSetting | null>(null);
  const modeSheet = useRef<SheetHandle>(null);

  const reloadEvents = useCallback(async () => {
    const rows = await loadEvents(userId);
    if (rows) setEvents(rows); // a failed reload keeps what's on screen
    return rows !== null;
  }, [userId]);

  // Phone: is calendar access allowed? If so, give any calendar den. hasn't seen yet a
  // settings row (Not shared), so new calendars show up here. Then load everything.
  const refresh = useCallback(async () => {
    if (!IS_WEB) {
      if (await hasCalendarPermission()) {
        setAccess('granted');
        const phone = await listPhoneCalendars().catch(() => null);
        if (phone) {
          setPhoneKeys(new Set(phone.map((c) => c.key)));
          await addSources(
            userId,
            phone.map((c) => ({ calendar_key: c.key, name: c.name, color: c.color, mode: 'off' as const }))
          );
        }
      } else {
        setAccess((was) => (was === 'denied' ? 'denied' : 'ask'));
      }
    }
    const [loadedSources, loaded] = await Promise.all([loadSources(userId), reloadEvents()]);
    if (loadedSources) setSources(loadedSources);
    if (!loadedSources || !loaded) showToast("Couldn't reach den. Try again in a bit.");
  }, [userId, reloadEvents, showToast]);

  // When the page opens, and again when you come back to den. (from the phone's settings, say).
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  // Android's back button closes an open sheet first. (Added after the page's own listener,
  // so it's asked first.)
  const sheetOpen = modeFor !== null;
  useEffect(() => {
    if (!sheetOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      modeSheet.current?.close();
      return true;
    });
    return () => sub.remove();
  }, [sheetOpen]);

  const fail = (line: string) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    toast.show(line);
  };

  // ── connecting ──
  const connect = async () => {
    setConnecting(true);
    if ((await askCalendarPermission()) === 'denied') {
      setAccess('denied');
      setConnecting(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      return;
    }
    await refresh();
    setConnecting(false);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };

  // ── a calendar's sharing ──
  const pickMode = async (source: SourceSetting, mode: CalendarMode) => {
    modeSheet.current?.close();
    if (mode === source.mode) return;
    const swap = (to: CalendarMode) =>
      setSources((list) => list?.map((s) => (s.calendar_key === source.calendar_key ? { ...s, mode: to } : s)) ?? list);
    swap(mode); // shows at once; goes back if the save fails
    if (!(await setSourceMode(userId, source.calendar_key, mode))) {
      swap(source.mode);
      fail(copy.saveFailed);
      return;
    }
    const result = await importNow(userId);
    await reloadEvents();
    if (result.ok) toast.show(copy.modeSaved(source.name, mode));
    else fail(importToast(result));
  };

  // ── import + reset ──
  const runImport = async () => {
    if (importing) return;
    setImporting(true);
    const result = await importNow(userId);
    await reloadEvents();
    setImporting(false);
    if (result.ok) toast.show(importToast(result));
    else fail(importToast(result));
  };

  const reset = async () => {
    if (!(await resetCalendar(userId))) return copy.resetFailed;
    await reloadEvents();
    toast.show(copy.resetDone);
  };

  // ── what to show ──
  // On the phone, only calendars that are still on it (one deleted from the phone just disappears).
  const shownSources = (sources ?? [])
    .filter((s) => access === 'web' || !phoneKeys || phoneKeys.has(s.calendar_key))
    .sort((a, b) => a.name.localeCompare(b.name));
  const sourceByKey = new Map((sources ?? []).map((s) => [s.calendar_key, s]));
  const anyShared = shownSources.some((s) => s.mode !== 'off');
  const connected = access === 'granted';

  return (
    <SubPage
      title={copy.title}
      fallback="/profile"
      toast={toast.current}
      overlay={
        modeFor && (
          <View style={StyleSheet.absoluteFill}>
            <ModeSheet
              ref={modeSheet}
              name={modeFor.name}
              mode={sourceByKey.get(modeFor.calendar_key)?.mode ?? modeFor.mode}
              sampleTitle={events?.find((r) => r.calendar_key === modeFor.calendar_key && r.title)?.title ?? null}
              onPick={(mode) => void pickMode(modeFor, mode)}
              onClosed={() => setModeFor(null)}
            />
          </View>
        )
      }
    >
      {/* The top card: connect / can't see / website. Nothing while checking. */}
      {access === 'web' && (
        <Animated.View entering={enterAt(60)}>
          <NoteCard icon={Smartphone} title={copy.webTitle} line={events?.length ? copy.webLine : copy.webLineEmpty} />
        </Animated.View>
      )}
      {access === 'ask' && (
        <Animated.View entering={enterAt(60)}>
          <NoteCard
            icon={CalendarDays}
            title={copy.connectTitle}
            line={copy.connectLine}
            button={{ label: connecting ? copy.connecting : copy.connect, onPress: connecting ? undefined : () => void connect() }}
          />
        </Animated.View>
      )}
      {access === 'denied' && (
        <Animated.View entering={FadeIn.duration(motion.normal)}>
          <NoteCard
            icon={CalendarOff}
            title={copy.deniedTitle}
            line={copy.deniedLine}
            button={{ label: copy.openSettings, onPress: () => void Linking.openSettings().catch(() => {}) }}
          />
        </Animated.View>
      )}

      {/* calendars: on the phone once connected; on the website, read-only (changes need the phone
          to import them, or a calendar switched off would stay visible until then). */}
      {(connected || (access === 'web' && shownSources.length > 0)) && sources && (
        <Animated.View entering={enterAt(120)}>
          <SectionLabel note={connected ? copy.calendarsNote : undefined}>{copy.calendarsLabel}</SectionLabel>
          <Group>
            {shownSources.length === 0 ? (
              <Text style={styles.empty}>{copy.noPhoneCalendars}</Text>
            ) : (
              shownSources.map((s) => (
                <CalendarSourceRow key={s.calendar_key} source={s} onPress={connected ? () => setModeFor(s) : undefined} />
              ))
            )}
          </Group>
          {connected && shownSources.length > 0 && !anyShared && <Text style={styles.hint}>{copy.allOff}</Text>}
        </Animated.View>
      )}

      {connected && (
        <Animated.View entering={enterAt(180)} style={styles.actions}>
          <Group>
            <Row
              title={copy.importTitle}
              subtitle={importing ? copy.importing : copy.importSubtitle}
              onPress={importing ? undefined : () => void runImport()}
              chevron={!importing}
            />
          </Group>
          <HoldToConfirmRow
            title={copy.resetTitle}
            busyTitle={copy.resetBusy}
            subtitle={copy.resetSubtitle}
            warning={() => copy.resetWarning}
            onConfirm={reset}
            screenReaderTitle={copy.resetScreenReaderTitle}
            screenReaderConfirmTitle={copy.resetScreenReaderConfirm}
            resetWhenDone
          />
        </Animated.View>
      )}

      {access !== 'checking' && (
        <Animated.View entering={enterAt(240)}>
          <Text style={styles.footer}>{copy.footer}</Text>
        </Animated.View>
      )}
    </SubPage>
  );
}

// ─── the top card ─────────────────────────────────────────────────────────────
function NoteCard({
  icon: Icon,
  title,
  line,
  button,
}: {
  icon: LucideIcon;
  title: string;
  line: string;
  button?: { label: string; onPress?: () => void };
}) {
  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <View style={styles.badge}>
          <Icon size={22} color={colors.text} strokeWidth={2.2} />
        </View>
        <Text style={styles.cardTitle}>{title}</Text>
      </View>
      <Text style={styles.cardLine}>{line}</Text>
      {button && (
        <PressableScale
          style={[styles.button, !button.onPress && styles.buttonBusy]}
          onPress={button.onPress}
          disabled={!button.onPress}
          accessibilityRole="button"
          accessibilityLabel={button.label}
        >
          <Text style={type.button}>{button.label}</Text>
        </PressableScale>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.cardLg,
    padding: 20,
    gap: space.md,
    ...shadow.card,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  badge: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.subtleFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    flex: 1,
    fontFamily: fonts.extraBold,
    fontSize: 20,
    letterSpacing: -0.4,
    color: colors.text,
  },
  cardLine: {
    ...type.body,
    color: colors.textMuted,
  },
  button: {
    minHeight: touchTarget + 8,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xl,
    marginTop: space.xs,
  },
  buttonBusy: {
    opacity: 0.6,
  },
  empty: {
    ...type.body,
    color: colors.textMuted,
    padding: 20,
  },
  hint: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
    marginTop: space.sm,
    marginHorizontal: space.xs,
  },
  actions: {
    gap: space.sm,
  },
  footer: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
    textAlign: 'center',
    paddingHorizontal: space.lg,
  },
});
