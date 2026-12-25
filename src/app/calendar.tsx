// Profile → Calendar: "your calendar." Choose what your suite sees of your week.
// (Also opened from my own roommate page's "Connect calendar".)
//
// Top to bottom:
//   - A card, depending on where things stand:
//       not connected  → "Bring your week in." + black "Connect calendar" (asks Android for
//                        calendar access, then lists the phone's calendars and
//                        imports them. New ones copy how you share the others; the very
//                        first ones show event names)
//       said no        → "den. can't see your calendar." + "Open settings"
//       website, no link added yet → "Bring your week in." + black "Paste calendar link", then
//                        "where's your calendar?": how to find the link (LinkHelpSheet)
//   - calendars: one row per calendar with how it's shared. Tap → ModeSheet (Not shared /
//     titles / "Busy" / team, each with an example of what roommates see). Picking one saves it
//     (calendar_sources) and imports straight away, so the change shows at once.
//   - Import updates: check the calendars now (den. also does it by itself when opened).
//   - Hold to reset calendar: forget every calendar, link, event and edit. Back to the first card.
//
// Two kinds of calendar (isLinkKey tells them apart):
//   - from the phone: read and changed only in the Android app. The website lists them, that's all.
//   - added by pasting a link: added on the website, changed and removed anywhere. When a link
//     can't be read, its row says so and its events stay.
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
import { CalendarDays, CalendarOff, Plus } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { AddLinkSheet } from '../components/calendar/AddLinkSheet';
import { CalendarSourceRow } from '../components/calendar/CalendarSourceRow';
import { LinkHelpRows, LinkHelpSheet } from '../components/calendar/LinkHelpSheet';
import { ModeSheet } from '../components/calendar/ModeSheet';
import { SheetDialog } from '../components/calendar/SheetDialog';
import { HoldToConfirmRow } from '../components/HoldToConfirmRow';
import { PressableScale } from '../components/PressableScale';
import { Group, Row, SectionLabel } from '../components/settings/SettingsList';
import { SubPage, enterAt } from '../components/settings/SubPage';
import type { SheetHandle } from '../components/Sheet';
import { useToast } from '../components/Toast';
import { askCalendarPermission, hasCalendarPermission, listPhoneCalendars } from '../lib/calendar/device';
import { loadEvents } from '../lib/calendar/events';
import { removeLink, type LinkState } from '../lib/calendar/links';
import { hasPhoneCalendar, isLinkKey, modeForNew, newSources, type SourceSetting } from '../lib/calendar/merge';
import {
  addSources,
  importAfterChange,
  importNow,
  lastLinkStates,
  loadSources,
  resetCalendar,
  setSourceMode,
  type ImportResult,
} from '../lib/calendar/sync';
import type { CalendarEventRow, CalendarMode } from '../lib/calendar/types';
import { calendarCopy as copy, importToast } from '../lib/calendarCopy';
import { calendarLinkCopy as linkCopy, linkStateLine, type HelpKey } from '../lib/calendarLinkCopy';
import * as Haptics from '../lib/haptics';
import { pasteOnWeb } from '../lib/webClipboard';
import { IS_WEB } from '../lib/webMotion';
import { useSession } from '../state/Session';
import { colors, fonts, motion, radius, shadow, space, touchTarget, type } from '../theme';

// Where things stand with the phone's calendar.
//   checking → finding out; granted → allowed and connected; ask → not connected yet (or access
//   was taken back, or you reset);
//   denied → said no just now; web → the website, where calendars are added by link.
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
  const [linkStates, setLinkStates] = useState<Record<string, LinkState>>({}); // how each pasted link did last time

  // The open sheet, if any (kept until it has slid away).
  const [modeFor, setModeFor] = useState<SourceSetting | null>(null);
  const modeSheet = useRef<SheetHandle>(null);
  const [adding, setAdding] = useState<{ link: string } | null>(null); // the "Paste your link." sheet
  const addSheet = useRef<SheetHandle>(null);
  const [helping, setHelping] = useState<{ start: HelpKey | null } | null>(null); // "where's your calendar?"
  const helpSheet = useRef<SheetHandle>(null);

  const reloadEvents = useCallback(async () => {
    const rows = await loadEvents(userId);
    if (rows) setEvents(rows); // a failed reload keeps what's on screen
    return rows !== null;
  }, [userId]);

  // Waits for an import, then shows what it brought in.
  const finishImport = useCallback(
    async (running: Promise<ImportResult>) => {
      setImporting(true);
      const result = await running;
      if (result.ok) setLinkStates(result.links);
      await reloadEvents();
      setImporting(false);
      return result;
    },
    [reloadEvents]
  );

  // Load everything. Phone, once connected: any calendar den. hasn't seen yet joins the list,
  // shared the way the others are, and gets imported. Android's permission alone doesn't count as connected: it's still
  // there after a reset, and then the calendars must stay gone until you tap Connect again.
  const tappedConnect = useRef(false);
  const refresh = useCallback(async () => {
    const allowed = !IS_WEB && (await hasCalendarPermission());
    const [listed, loaded] = await Promise.all([loadSources(userId), reloadEvents()]);
    let loadedSources = listed;
    if (!IS_WEB && !allowed) setAccess((was) => (was === 'denied' ? 'denied' : 'ask'));
    if (allowed && listed) {
      if (tappedConnect.current || hasPhoneCalendar(listed)) {
        const phone = await listPhoneCalendars().catch(() => null);
        if (phone) {
          setPhoneKeys(new Set(phone.map((c) => c.key)));
          const fresh = newSources(phone, listed);
          if (fresh.length > 0) {
            loadedSources = (await addSources(userId, fresh)) ? await loadSources(userId) : null;
            if (loadedSources) void finishImport(importAfterChange(userId));
          }
        }
        setAccess('granted');
      } else {
        setAccess('ask');
      }
    }
    if (loadedSources) setSources(loadedSources);
    // Waits for an import that's running (den. just opened, say), so nothing waits for this.
    void lastLinkStates(userId).then(setLinkStates);
    if (!loadedSources || !loaded) showToast("Couldn't reach den. Try again in a bit.");
  }, [userId, reloadEvents, finishImport, showToast]);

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
  const sheetOpen = modeFor !== null || adding !== null || helping !== null;
  useEffect(() => {
    if (!sheetOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      (modeSheet.current ?? addSheet.current ?? helpSheet.current)?.close();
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
    tappedConnect.current = true;
    await refresh();
    setConnecting(false);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };

  // ── adding by link (website) ──
  // Reading what's copied has to be the very first thing in the tap (webClipboard.ts). The sheet
  // doesn't wait for it: a browser may be asking "Paste?" and get no answer.
  const openAddLink = () => {
    const copied = pasteOnWeb();
    const open = () => {
      setAdding({ link: '' });
      void copied.then((text) => {
        // Only a link: whatever else was copied is none of den.'s business.
        const link = text?.match(/(?:https?|webcals?):\/\/\S+/i)?.[0];
        if (link) setAdding((now) => now && { link });
      });
    };
    if (helpSheet.current) helpSheet.current.close(open); // came from the help steps: one sheet at a time
    else open();
  };

  // The server saves it as Not shared, so set it to match the others, then on to the sheet where you can
  // change that. Saved BEFORE the sheet opens, so it can't land on top of a choice made there.
  const added = async (source: SourceSetting) => {
    const mode = modeForNew(sources ?? []);
    const shared = mode !== 'off' && (await setSourceMode(userId, source.calendar_key, mode));
    const saved = shared ? { ...source, mode } : source; // failed? It says Not shared, which is true.
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setSources((list) => [...(list ?? []), saved]);
    addSheet.current?.close(() => setModeFor(saved));
    if (shared) void finishImport(importAfterChange(userId));
  };

  const remove = async (source: SourceSetting) => {
    if (!(await removeLink(userId, source.calendar_key))) return linkCopy.removeFailed;
    setSources((list) => list?.filter((s) => s.calendar_key !== source.calendar_key) ?? list);
    modeSheet.current?.close();
    const isApple = source.calendar_key.startsWith('link:apple-');
    toast.show(linkCopy.removed(source.name, isApple), { long: isApple });
    // An import that was halfway through may have put events back: this one clears them.
    void finishImport(importAfterChange(userId));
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
    const result = await finishImport(importAfterChange(userId));
    if (result.ok) toast.show(copy.modeSaved(source.name, mode));
    else fail(importToast(result));
  };

  // ── import + reset ──
  const runImport = async () => {
    if (importing) return;
    const result = await finishImport(importNow(userId));
    if (result.ok) toast.show(importToast(result));
    else fail(importToast(result));
  };

  const reset = async () => {
    if (!(await resetCalendar(userId))) return copy.resetFailed;
    tappedConnect.current = false;
    setSources([]);
    setEvents([]);
    setLinkStates({});
    if (!IS_WEB) setAccess((was) => (was === 'denied' ? 'denied' : 'ask'));
    toast.show(copy.resetDone);
  };

  // ── what to show ──
  // On the phone, only calendars that are still on it (one deleted from the phone just disappears).
  // Without calendar access there, only the linked ones. The website lists everything.
  const connected = access === 'granted';
  const shownSources = (sources ?? [])
    .filter(
      (s) => access === 'web' || isLinkKey(s.calendar_key) || (connected && (!phoneKeys || phoneKeys.has(s.calendar_key)))
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  const sourceByKey = new Map((sources ?? []).map((s) => [s.calendar_key, s]));
  const canChange = (s: SourceSetting) => connected || isLinkKey(s.calendar_key);
  const anyLinks = shownSources.some((s) => isLinkKey(s.calendar_key));
  const anyShared = shownSources.some((s) => s.mode !== 'off');

  return (
    <SubPage
      title={copy.title}
      fallback="/profile"
      toast={toast.current}
      overlay={
        modeFor ? (
          <SheetDialog key="mode" label={modeFor.name} sheet={modeSheet}>
            <ModeSheet
              ref={modeSheet}
              name={modeFor.name}
              mode={sourceByKey.get(modeFor.calendar_key)?.mode ?? modeFor.mode}
              sampleTitle={events?.find((r) => r.calendar_key === modeFor.calendar_key && r.title)?.title ?? null}
              onPick={(mode) => void pickMode(modeFor, mode)}
              onRemove={isLinkKey(modeFor.calendar_key) ? () => remove(modeFor) : undefined}
              onClosed={() => setModeFor(null)}
            />
          </SheetDialog>
        ) : adding ? (
          <SheetDialog key="add" label={linkCopy.paste} sheet={addSheet}>
            <AddLinkSheet
              ref={addSheet}
              link={adding.link}
              onAdded={added}
              onHelp={() => addSheet.current?.close(() => setHelping({ start: null }))}
              onClosed={() => setAdding(null)}
            />
          </SheetDialog>
        ) : (
          helping && (
            <SheetDialog key="help" label={linkCopy.helpLabel} sheet={helpSheet}>
              <LinkHelpSheet
                ref={helpSheet}
                start={helping.start}
                onPaste={openAddLink}
                onDone={() => helpSheet.current?.close()}
                onClosed={() => setHelping(null)}
              />
            </SheetDialog>
          )
        )
      }
    >
      {/* The top card: connect / can't see / paste a link. Nothing while checking. */}
      {access === 'web' && sources && !anyLinks && (
        <Animated.View entering={enterAt(60)}>
          <NoteCard
            icon={CalendarDays}
            title={linkCopy.cardTitle}
            line={linkCopy.cardLine(modeForNew(sources))}
            button={{ label: linkCopy.paste, onPress: openAddLink }}
          />
        </Animated.View>
      )}
      {access === 'web' && sources && !anyLinks && (
        <Animated.View entering={enterAt(120)}>
          <SectionLabel>{linkCopy.helpLabel}</SectionLabel>
          <LinkHelpRows onPick={(start) => setHelping({ start })} />
        </Animated.View>
      )}
      {access === 'ask' && (
        <Animated.View entering={enterAt(60)}>
          <NoteCard
            icon={CalendarDays}
            title={copy.connectTitle}
            line={copy.connectLine(modeForNew(sources ?? []))}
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

      {/* calendars. Phone ones can't be changed on the website: that needs the phone to import them,
          or a calendar switched off would stay visible until then. */}
      {(connected || shownSources.length > 0) && sources && (
        <Animated.View entering={enterAt(120)}>
          <SectionLabel note={connected || anyLinks ? copy.calendarsNote : undefined}>{copy.calendarsLabel}</SectionLabel>
          <Group>
            {shownSources.length === 0 ? (
              <Text style={styles.empty}>{copy.noPhoneCalendars}</Text>
            ) : (
              shownSources.map((s) => (
                <CalendarSourceRow
                  key={s.calendar_key}
                  source={s}
                  note={s.mode === 'off' ? undefined : linkStateLine(linkStates[s.calendar_key])}
                  onPress={canChange(s) ? () => setModeFor(s) : undefined}
                />
              ))
            )}
            {access === 'web' && anyLinks && (
              <Row
                title={linkCopy.addAnother}
                leading={
                  <View style={styles.plus}>
                    <Plus size={20} color={colors.text} strokeWidth={2.4} />
                  </View>
                }
                onPress={openAddLink}
                chevron={false}
              />
            )}
          </Group>
          {(connected || anyLinks) && shownSources.length > 0 && !anyShared && <Text style={styles.hint}>{copy.allOff}</Text>}
          {access === 'web' && shownSources.some((s) => !canChange(s)) && <Text style={styles.hint}>{copy.webPhoneNote}</Text>}
        </Animated.View>
      )}

      {(connected || anyLinks) && (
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
  plus: {
    width: 14, // the same column as the calendars' dots
    marginRight: space.xs,
    alignItems: 'center',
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
