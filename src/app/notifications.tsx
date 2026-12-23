// Settings → Notifications: "notifications." (design/Settings — notifications@2x.png + Notis extended.png)
//
// Top to bottom:
//   - Phone off: if this phone isn't allowing den.'s notifications, a card says so with
//     "Open phone settings" (or "Turn on", if Android can still ask), and everything below is
//     dimmed and can't be tapped until it's on (nothing would reach this phone anyway).
//   - status pings: the master switch. Off dims the statuses. Roommates and quiet count for plans
//     too, so they only dim when Plans is off as well.
//   - ping me when someone is…: one switch per status, with its dot colour.
//   - also ping me about: Plans. Not under the master switch, which is only about statuses.
//   - roommates: one switch each. Off = muted: their avatar fades and it says "Muted". They're
//     never told, and the database makes sure they can't find out (0021).
//   - quiet: Sleep time (no pings while MY status is Sleeping) and Quiet hours → its own page.
//   - a footer note.
//
// Every switch saves the moment it's flipped (src/state/NotificationPrefs.tsx). If the save
// fails, the switch goes back, with an error buzz and a toast, like everywhere else in den.
// The settings belong to the account, not the phone: change them on the web and the phone
// follows. So they work on web too; only the "phone off" card is phone-only.
//
// The design's shopping-list switch is left out until the list sends pings (docs/TECH-NOTES.md).
// So is "Everything else": den. only has these six statuses.

import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Redirect, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { BellOff, CalendarDays, Clock, Moon } from 'lucide-react-native';

import { AutoHeight } from '../components/AutoHeight';
import { Avatar } from '../components/Avatar';
import { PressableScale } from '../components/PressableScale';
import { Dim } from '../components/settings/Dim';
import { Group, Row, SectionLabel } from '../components/settings/SettingsList';
import { SubPage, enterAt } from '../components/settings/SubPage';
import { Toggle } from '../components/Toggle';
import { useToast } from '../components/Toast';
import * as Haptics from '../lib/haptics';
import { describeQuiet, notificationsCopy as copy } from '../lib/notificationCopy';
import { statusPrefKey } from '../lib/notificationPrefs';
import type { PrefsPatch } from '../lib/notificationPrefs';
import { statusChipLabels, statusOrder } from '../lib/statusCopy';
import { usePushPermission } from '../lib/usePushPermission';
import type { Member } from '../lib/members';
import { useNotificationPrefs } from '../state/NotificationPrefs';
import type { PrefsOutcome } from '../state/NotificationPrefs';
import { useSession } from '../state/Session';
import { useSuite } from '../state/Suite';
import { colors, fonts, motion, radius, shadow, space, statusColors, touchTarget, type } from '../theme';

export default function NotificationsScreen() {
  const { userId } = useSession();
  if (!userId) return <Redirect href="/" />; // signed out (say, an old browser tab)
  return <NotificationsPage userId={userId} />;
}

function NotificationsPage({ userId }: { userId: string }) {
  const router = useRouter();
  const toast = useToast();
  const { prefs, muted, ready, changePrefs, setMuted, refresh } = useNotificationPrefs();
  const { members } = useSuite();
  const { permission, ask } = usePushPermission();
  const phoneOff = permission === 'ask' || permission === 'blocked';

  // Fresh from the database each time the page opens (they may have changed on another device).
  // Couldn't reach it? Say so: what's showing is this device's last copy (or the defaults).
  const showToast = toast.show; // stable (a useCallback), unlike the toast object itself
  useEffect(() => {
    refresh().then((ok) => {
      if (!ok) showToast(copy.loadFailed);
    });
  }, [refresh, showToast]);

  const report = (outcome: PrefsOutcome) => {
    if (outcome === 'saved' || outcome === 'superseded') return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    toast.show(copy.failed(outcome));
  };
  const change = (patch: PrefsPatch) => changePrefs(patch).then(report);

  const roommates = (members ?? []).filter((m) => m.id !== userId);

  return (
    <SubPage title={copy.title} fallback="/settings" toast={toast.current}>
      <PhoneOffCard
        permission={permission}
        onOpenSettings={() => Linking.openSettings().catch(() => {})}
        onTurnOn={() => ask()}
      />

      <Dim when={phoneOff} style={styles.stack}>
        <Animated.View entering={enterAt(60)}>
          <SectionLabel>{copy.masterLabel}</SectionLabel>
          <Dim when={!ready}>
            <Group>
              <Row
                title={copy.masterTitle}
                subtitle={copy.masterSubtitle}
                right={<Toggle value={prefs.pingsOn} onChange={(on) => change({ pingsOn: on })} label={copy.masterTitle} />}
              />
            </Group>
          </Dim>
        </Animated.View>

        <Dim when={!ready || !prefs.pingsOn}>
          <Animated.View entering={enterAt(120)}>
            <SectionLabel>{copy.statusesLabel}</SectionLabel>
            <Group>
              {statusOrder.map((key) => (
                <Row
                  key={key}
                  title={statusChipLabels[key]}
                  leading={<View style={[styles.dot, { backgroundColor: statusColors[key].dot }]} />}
                  right={
                    <Toggle
                      value={prefs[statusPrefKey[key]] as boolean}
                      onChange={(on) => change({ [statusPrefKey[key]]: on })}
                      label={`Ping me when someone is ${statusChipLabels[key].toLowerCase()}`}
                    />
                  }
                />
              ))}
            </Group>
          </Animated.View>
        </Dim>

        <Animated.View entering={enterAt(180)}>
          <SectionLabel>{copy.alsoLabel}</SectionLabel>
          <Dim when={!ready}>
            <Group>
              <Row
                title={copy.plansTitle}
                subtitle={copy.plansSubtitle}
                leading={
                  <IconBadge bg={statusColors.hang.tagBg}>
                    <CalendarDays size={20} color={statusColors.hang.tagText} strokeWidth={2.2} />
                  </IconBadge>
                }
                right={<Toggle value={prefs.pingPlans} onChange={(on) => change({ pingPlans: on })} label={copy.plansTitle} />}
              />
            </Group>
          </Dim>
        </Animated.View>

        <Dim when={!ready || (!prefs.pingsOn && !prefs.pingPlans)} style={styles.stack}>
          <Animated.View entering={enterAt(240)}>
            <SectionLabel note={copy.roommatesNote}>{copy.roommatesLabel}</SectionLabel>
            <Group>
              {roommates.length === 0 ? (
                <Text style={styles.empty}>{copy.noRoommates}</Text>
              ) : (
                roommates.map((m) => (
                  <RoommateRow
                    key={m.id}
                    member={m}
                    muted={muted.has(m.id)}
                    onChange={(on) => setMuted(m.id, !on).then(report)}
                  />
                ))
              )}
            </Group>
          </Animated.View>

          <Animated.View entering={enterAt(300)}>
            <SectionLabel>{copy.quietLabel}</SectionLabel>
            <Group>
              <Row
                title={copy.sleepTitle}
                subtitle={copy.sleepSubtitle}
                leading={
                  <IconBadge bg={statusColors.sleeping.tagBg}>
                    <Moon size={20} color={statusColors.sleeping.tagText} strokeWidth={2.2} />
                  </IconBadge>
                }
                right={<Toggle value={prefs.sleepTime} onChange={(on) => change({ sleepTime: on })} label={copy.sleepTitle} />}
              />
              <Row
                title={copy.quietTitle}
                subtitle={prefs.quietOn ? describeQuiet(prefs.quietFrom, prefs.quietUntil, prefs.quietNights) : copy.quietSubtitleOff}
                leading={
                  <IconBadge bg={colors.subtleFill}>
                    <Clock size={20} color={colors.textMuted} strokeWidth={2.2} />
                  </IconBadge>
                }
                value={prefs.quietOn ? 'On' : 'Off'}
                onPress={() => router.push('/quiet-hours')}
              />
            </Group>
          </Animated.View>
        </Dim>
      </Dim>

      <Animated.View entering={enterAt(360)}>
        <Text style={styles.footer}>{copy.footer}</Text>
      </Animated.View>
    </SubPage>
  );
}

// ─── the "phone off" card ─────────────────────────────────────────────────────
// Its space glides open and shut (AutoHeight), so coming back from the phone's settings with
// notifications on makes it fold away instead of vanishing.
const SHADOW_ROOM = 16; // AutoHeight clips: room around the card for its soft shadow

function PhoneOffCard({
  permission,
  onOpenSettings,
  onTurnOn,
}: {
  permission: ReturnType<typeof usePushPermission>['permission'];
  onOpenSettings: () => void;
  onTurnOn: () => void;
}) {
  const show = permission === 'ask' || permission === 'blocked';
  const canAsk = permission === 'ask';
  return (
    <AutoHeight style={styles.cardBox} contentStyle={show ? styles.cardBoxInside : undefined}>
      {show && (
        <View style={styles.card}>
          <View style={styles.cardTop}>
            <IconBadge bg={colors.subtleFill} size={44}>
              <BellOff size={22} color={colors.text} strokeWidth={2.2} />
            </IconBadge>
            <Text style={styles.cardTitle}>{copy.phoneOffTitle}</Text>
          </View>
          <Text style={styles.cardLine}>{canAsk ? copy.phoneAskLine : copy.phoneOffLine}</Text>
          <PressableScale
            style={styles.button}
            onPress={canAsk ? onTurnOn : onOpenSettings}
            accessibilityRole="button"
            accessibilityLabel={canAsk ? copy.turnOn : copy.openSettings}
          >
            <Text style={type.button}>{canAsk ? copy.turnOn : copy.openSettings}</Text>
          </PressableScale>
        </View>
      )}
    </AutoHeight>
  );
}

// ─── a roommate's row ─────────────────────────────────────────────────────────
// On = pings from them. Off = muted: the avatar fades back and "Muted" appears.
function RoommateRow({ member, muted, onChange }: { member: Member; muted: boolean; onChange: (on: boolean) => void }) {
  const fade = useSharedValue(muted ? 0.4 : 1);
  useEffect(() => {
    fade.set(withTiming(muted ? 0.4 : 1, { duration: motion.normal, easing: Easing.out(Easing.quad) }));
  }, [muted, fade]);
  const faded = useAnimatedStyle(() => ({ opacity: fade.value }));

  return (
    <Row
      title={member.name}
      subtitle={muted ? copy.muted : undefined}
      leading={
        <Animated.View style={faded}>
          <Avatar person={member} size={40} />
        </Animated.View>
      }
      right={<Toggle value={!muted} onChange={onChange} label={`Pings from ${member.name}`} />}
    />
  );
}

function IconBadge({ bg, size = 40, children }: { bg: string; size?: number; children: ReactNode }) {
  return <View style={[styles.badge, { width: size, height: size, backgroundColor: bg }]}>{children}</View>;
}

const styles = StyleSheet.create({
  stack: {
    gap: space.xl,
  },
  dot: {
    width: 14,
    height: 14,
    borderRadius: radius.pill,
    marginRight: space.xs,
  },
  badge: {
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    ...type.body,
    color: colors.textMuted,
    padding: 20,
  },
  footer: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
    textAlign: 'center',
    paddingHorizontal: space.lg,
  },
  // The card's box sits between two of the page's 24 px gaps. Folded away it must cancel one of
  // them (margins add up to -24), and open it must leave 24 above and below the card. So: pulled
  // out by SHADOW_ROOM on the sides and top (room for the shadow), and 8 at the bottom, with the
  // same amounts as padding inside while the card shows.
  cardBox: {
    marginHorizontal: -SHADOW_ROOM,
    marginTop: -SHADOW_ROOM,
    marginBottom: -(space.xl - SHADOW_ROOM),
  },
  cardBoxInside: {
    paddingHorizontal: SHADOW_ROOM,
    paddingTop: SHADOW_ROOM,
    paddingBottom: space.xl - SHADOW_ROOM,
  },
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
});
