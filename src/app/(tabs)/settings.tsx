// Settings (design/Settings extended.png). Scrolls, top to bottom:
//
//   - Profile card: me, as roommates see me. Opens Settings → Profile ("you.", src/app/profile.tsx).
//   - your suite: its name (the owner can rename it: SuiteNameRow), everyone in it, Invite
//     (opens the same Invite sheet as Home's + menu), and "Hold to leave" (HoldToConfirmRow).
//   - notifications: one row → Settings → Notifications (src/app/notifications.tsx). Its value
//     says On / Off (the "Status pings" switch), or "Off in phone settings" when this phone
//     isn't allowing den.'s notifications.
//   - privacy: Location sharing (src/app/location-sharing.tsx). (Calendar lives on Profile,
//     next to the preview of what the suite sees of your week.)
//   - feel: Haptics on/off (saved on this phone: src/lib/haptics.ts), and Motion, which follows
//     the phone's "reduce motion" setting (Reanimated does that by itself).
//   - help: Help and feedback (src/app/help.tsx): email us, report someone.
//   - about: Privacy policy and Terms (pages on den.ericzhong.ca, in the browser), and Open
//     source (src/app/licenses.tsx).
//   - account: Sign out, then Sign out everywhere (both tap twice: ConfirmRow).
//   - developer: only in development builds (__DEV__), never in a release build.
//     Pretend I'm offline, Expire my status in 1 minute, Reset pings card (phone only),
//     What's on my phone's calendar? (phone only),
//     Restart onboarding.
//
// Leaving and signing out don't navigate anywhere themselves: the tabs notice you're in no
// suite (→ Find your suite) or signed out (→ Welcome) and go there (src/app/(tabs)/_layout.tsx).
//
// Like every tab, this one is built when the app opens (lazy: false), so its entrance plays
// then, not each time you switch to it.

import { useState } from 'react';
import { Alert, Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { ChevronRight } from 'lucide-react-native';

import { ConfirmRow } from '../../components/ConfirmRow';
import { HoldToConfirmRow } from '../../components/HoldToConfirmRow';
import { useIslandClearance } from '../../components/IslandTabBar';
import { PressableScale } from '../../components/PressableScale';
import { Group, Row, SectionLabel } from '../../components/settings/SettingsList';
import { SuiteNameRow } from '../../components/settings/SuiteNameRow';
import { Toast, useToast } from '../../components/Toast';
import { Toggle } from '../../components/Toggle';
import { describePhoneCalendars } from '../../lib/calendar/device';
import { loadSources } from '../../lib/calendar/sync';
import { setFakeOffline, useFakeOffline } from '../../lib/devNetwork';
import * as Haptics from '../../lib/haptics';
import { resetPingsCard } from '../../lib/pingsCardSnooze';
import { pretendPingTap } from '../../lib/push';
import type { PingTap } from '../../lib/push';
import { setHapticsEnabled, useHapticsEnabled } from '../../lib/haptics';
import { locationCopy } from '../../lib/locationCopy';
import type { Member } from '../../lib/members';
import { notificationsCopy } from '../../lib/notificationCopy';
import { PRIVACY_URL, TERMS_URL, openPage } from '../../lib/support';
import { aboutCopy, helpCopy } from '../../lib/supportCopy';
import { leaveCopy, leaveWarning } from '../../lib/suiteCopy';
import { usePushPermission } from '../../lib/usePushPermission';
import { useMyLocation } from '../../state/MyLocation';
import { useMyProfile, useMyStatus } from '../../state/MyStatus';
import { useNotificationPrefs } from '../../state/NotificationPrefs';
import { usePlans } from '../../state/Plans';
import { useSession } from '../../state/Session';
import { useSuite } from '../../state/Suite';
import { colors, fonts, motion, radius, space, shadow, type } from '../../theme';
import { Avatar } from '../../components/Avatar';

const SUITE_MAX = 8; // the database's cap (0001_init.sql)
const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const islandClearance = useIslandClearance();
  const router = useRouter();
  const toast = useToast();
  const openOnWeb = async (url: string) => {
    if (!(await openPage(url))) toast.show(aboutCopy.cantOpen);
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + space.xxl, paddingBottom: islandClearance + space.xl },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View entering={enter(0)}>
          <Text style={type.title}>settings.</Text>
        </Animated.View>

        <Animated.View entering={enter(40)}>
          <ProfileCard onPress={() => router.push('/profile')} />
        </Animated.View>

        <Animated.View entering={enter(80)}>
          <SuiteSection onInvite={() => router.push('/invite')} />
        </Animated.View>

        <Animated.View entering={enter(120)}>
          <NotificationsSection onOpen={() => router.push('/notifications')} />
        </Animated.View>

        <Animated.View entering={enter(160)}>
          <PrivacySection onLocation={() => router.push('/location-sharing')} />
        </Animated.View>

        <Animated.View entering={enter(200)}>
          <FeelSection />
        </Animated.View>

        <Animated.View entering={enter(240)}>
          <SectionLabel>help</SectionLabel>
          <Group>
            <Row title={helpCopy.rowTitle} subtitle={helpCopy.rowSubtitle} onPress={() => router.push('/help')} />
          </Group>
        </Animated.View>

        <Animated.View entering={enter(280)}>
          <SectionLabel>about</SectionLabel>
          <Group>
            <Row
              title={aboutCopy.privacyTitle}
              subtitle={aboutCopy.privacySubtitle}
              accessibilityHint={aboutCopy.opensBrowser}
              onPress={() => openOnWeb(PRIVACY_URL)}
            />
            <Row
              title={aboutCopy.termsTitle}
              subtitle={aboutCopy.termsSubtitle}
              accessibilityHint={aboutCopy.opensBrowser}
              onPress={() => openOnWeb(TERMS_URL)}
            />
            <Row
              title={aboutCopy.licensesTitle}
              subtitle={aboutCopy.licensesSubtitle}
              onPress={() => router.push('/licenses')}
            />
          </Group>
        </Animated.View>

        <Animated.View entering={enter(320)}>
          <SectionLabel>account</SectionLabel>
          <View style={styles.sectionGap}>
            <SignOutRow />
            <SignOutEverywhereRow />
          </View>
        </Animated.View>

        {/* __DEV__ is false in a real release build, so this section never ships. */}
        {__DEV__ && (
          <Animated.View entering={enter(360)}>
            <DeveloperSection onRestartOnboarding={() => router.replace('/onboarding')} />
          </Animated.View>
        )}

        <Text style={styles.footer}>den. {Constants.expoConfig?.version ?? ''} · made in Waterloo</Text>
      </ScrollView>
      <Toast toast={toast.current} bottom={islandClearance + space.sm} />
    </View>
  );
}

// ─── Profile ──────────────────────────────────────────────────────────────────
// Me, as roommates see me: tap to change name and colour.
function ProfileCard({ onPress }: { onPress: () => void }) {
  const { me } = useMyProfile();
  return (
    <PressableScale
      style={styles.profileCard}
      scaleTo={0.97}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Profile, ${me.name}`}
      accessibilityHint="Change your name and colour"
    >
      <Avatar person={me} size={56} />
      <View style={styles.profileText}>
        <Text style={styles.profileName} numberOfLines={1}>
          {me.name}
        </Text>
        <Text style={styles.profileSub}>Profile · name, colour, calendar</Text>
      </View>
      <ChevronRight size={20} color={colors.textMuted} strokeWidth={2.2} />
    </PressableScale>
  );
}

// ─── your suite ───────────────────────────────────────────────────────────────
function SuiteSection({ onInvite }: { onInvite: () => void }) {
  const { userId } = useSession();
  const { suite, members, leaveSuite } = useSuite();
  const owner = members?.find((m) => m.role === 'owner') ?? null;
  const isOwner = owner !== null && owner.id === userId;

  const leave = async () => {
    const result = await leaveSuite(); // worked → the tabs swap themselves for Find your suite
    if (!result.ok) return leaveCopy.problems[result.reason];
  };

  return (
    <View style={styles.sectionGap}>
      <View>
        <SectionLabel>your suite</SectionLabel>
        <Group>
          <SuiteNameRow isOwner={isOwner} ownerName={owner?.name ?? null} />
          {members?.map((m) => <RoommateRow key={m.id} member={m} isMe={m.id === userId} />)}
          <Row
            title="Invite a roommate"
            subtitle="Code, QR or a link"
            value={members ? `${members.length} of ${SUITE_MAX}` : undefined}
            onPress={onInvite}
          />
        </Group>
      </View>
      {/* Its own card, like the design's "Delete account": it's the one row here you can't undo. */}
      <HoldToConfirmRow
        title={leaveCopy.title}
        screenReaderTitle={leaveCopy.screenReaderTitle}
        screenReaderConfirmTitle={leaveCopy.confirmTitle}
        busyTitle={leaveCopy.busyTitle}
        subtitle={leaveCopy.subtitle(suite.name)}
        warning={() => leaveWarning(members, userId, suite.name)}
        onConfirm={leave}
      />
    </View>
  );
}

const joinedOn = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

function RoommateRow({ member, isMe }: { member: Member; isMe: boolean }) {
  const subtitle = [isMe && 'You', member.role === 'owner' ? 'Owner' : `Joined ${joinedOn(member.joinedAt)}`]
    .filter(Boolean)
    .join(' · ');
  return (
    <Row title={member.name} subtitle={subtitle} leading={<Avatar person={member} size={36} />} />
  );
}

// ─── notifications ────────────────────────────────────────────────────────────
// One row; everything else lives on its own page. On web there's no phone permission to check
// (unavailable), so it just follows the "Status pings" and "Plans" switches.
function NotificationsSection({ onOpen }: { onOpen: () => void }) {
  const { prefs } = useNotificationPrefs();
  const { permission } = usePushPermission();
  return (
    <View>
      <SectionLabel>notifications</SectionLabel>
      <Group>
        <Row
          title={notificationsCopy.rowTitle}
          subtitle={notificationsCopy.rowSubtitle}
          value={notificationsCopy.rowValue(prefs.pingsOn || prefs.pingPlans, permission)}
          onPress={onOpen}
        />
      </Group>
    </View>
  );
}

// ─── privacy ──────────────────────────────────────────────────────────────────
function PrivacySection({ onLocation }: { onLocation: () => void }) {
  const { mode, sharing, asking, problem, needsAsk } = useMyLocation();
  const stuck = !sharing && !asking && (needsAsk || !!problem);
  return (
    <View>
      <SectionLabel>privacy</SectionLabel>
      <Group>
        <Row
          title="Location sharing"
          subtitle="Only your suite can see it"
          value={stuck ? locationCopy.needsPermission : locationCopy.modes[mode].title}
          onPress={onLocation}
        />
      </Group>
    </View>
  );
}

// ─── feel ─────────────────────────────────────────────────────────────────────
// Motion: Reanimated slows every animation down to nothing when the phone asks for less motion
// (its default, ReduceMotion.System), and the few bigger effects check useReducedMotion()
// themselves. It reads the setting when den. opens, so a change shows next time.
// On Android, tapping the row opens the phone's accessibility settings, where the switch lives.
const openPhoneMotionSettings =
  Platform.OS === 'android'
    ? () => Linking.sendIntent('android.settings.ACCESSIBILITY_SETTINGS').catch(() => {})
    : undefined;

function FeelSection() {
  const hapticsOn = useHapticsEnabled();
  const reduceMotion = useReducedMotion();
  return (
    <View>
      <SectionLabel>feel</SectionLabel>
      <Group>
        <Row
          title="Haptics"
          subtitle={hapticsOn ? 'Little taps when you do things' : 'No buzzing'}
          right={
            <Toggle
              value={hapticsOn}
              onChange={(on) => {
                setHapticsEnabled(on);
                if (on) Haptics.selectionAsync().catch(() => {}); // one tap to say hello again
              }}
              label="Haptics"
            />
          }
        />
        <Row
          title="Motion"
          subtitle={reduceMotion ? 'Your phone asks for less motion' : 'Full motion, like your phone'}
          value="Match my phone"
          onPress={openPhoneMotionSettings}
          accessibilityHint={openPhoneMotionSettings ? "Opens your phone's accessibility settings" : undefined}
        />
      </Group>
    </View>
  );
}

// ─── account ──────────────────────────────────────────────────────────────────
function SignOutRow() {
  const { email, signOut } = useSession();
  return (
    <ConfirmRow
      title="Sign out"
      confirmTitle="Tap again to sign out"
      busyTitle="Signing out…"
      subtitle={email ?? 'Signed in'}
      warning={() => "You'll need a new code to get back in."}
      onConfirm={signOut} // the tabs then swap themselves for Welcome
    />
  );
}

// For a lost or borrowed phone: signs out every device, this one included (Session.tsx).
// If it fails (e.g. no signal), you stay signed in and the row says so.
function SignOutEverywhereRow() {
  const { signOutEverywhere } = useSession();
  return (
    <ConfirmRow
      title="Sign out everywhere"
      confirmTitle="Tap again to sign out everywhere"
      busyTitle="Signing out everywhere…"
      subtitle="Logs out your other phones too."
      warning={() => 'Every phone and browser, this one too.'}
      onConfirm={signOutEverywhere}
    />
  );
}

// ─── developer (dev builds only) ──────────────────────────────────────────────
function DeveloperSection({ onRestartOnboarding }: { onRestartOnboarding: () => void }) {
  const offline = useFakeOffline();
  const { myStatus, extendMyStatus } = useMyStatus();
  return (
    <View>
      <SectionLabel note="only in dev builds">developer</SectionLabel>
      <Group dashed>
        {/* Makes every Supabase request fail like there's no signal (src/lib/devNetwork.ts),
            so the error states can be tried on purpose. Turns itself off on reload. */}
        <Row
          title="Pretend I'm offline"
          subtitle={offline ? 'Every request fails. Reload to reset.' : undefined}
          right={<Toggle value={offline} onChange={setFakeOffline} label="Pretend I'm offline" />}
        />
        {/* Same status, ending a minute from now: the quick way to see the "ran out" card. */}
        <Row
          title="Expire my status in 1 minute"
          subtitle={myStatus ? undefined : 'Set a status first'}
          onPress={myStatus ? () => extendMyStatus(new Date(Date.now() + 60_000)) : undefined}
          chevron={!!myStatus}
        />
        {/* Forgets every "Not now" on the pings card (src/lib/pingsCardSnooze.ts). Phone only. */}
        {Platform.OS !== 'web' && <ResetPingsCardRow />}
        {Platform.OS !== 'web' && <PhoneCalendarRow />}
        {/* Act as if a ping was tapped (src/components/PingTapOpener.tsx). Works on web too. */}
        <PretendPingTapRows />
        {/* Replace (not push): onboarding takes over the whole app, like it will for a new user. */}
        <Row title="Restart onboarding" subtitle="See the welcome screens again" onPress={onRestartOnboarding} />
      </Group>
    </View>
  );
}

// Fires 3 s later, so there's time to open the status sheet or switch tabs first.
// "Someone not in the suite" and "a plan that's gone" use a made-up id, so they show their toast.
const PRETEND_DELAY = 3000;
const NOBODY = '00000000-0000-4000-8000-000000000000';

function PretendPingTapRows() {
  const { userId } = useSession();
  const { members } = useSuite();
  const roommate = members?.find((m) => m.id !== userId);
  const plan = usePlans().plans?.[0];
  const [fired, setFired] = useState<'roommate' | 'nobody' | 'plan' | 'gone' | null>(null);
  const pretend = (which: NonNullable<typeof fired>, tap: PingTap) => {
    pretendPingTap(tap, PRETEND_DELAY);
    setFired(which);
  };
  return (
    <>
      <Row
        title="Pretend a ping was tapped"
        subtitle={
          !roommate
            ? 'Needs a roommate in the suite'
            : fired === 'roommate'
              ? `Opening ${roommate.name}'s page in 3 s…`
              : `Opens ${roommate.name}'s page, 3 s from now`
        }
        onPress={roommate ? () => pretend('roommate', { userId: roommate.id }) : undefined}
        chevron={!!roommate}
      />
      <Row
        title="…from someone not in the suite"
        subtitle={fired === 'nobody' ? 'Home + toast in 3 s…' : 'Home + toast, 3 s from now'}
        onPress={() => pretend('nobody', { userId: NOBODY })}
      />
      <Row
        title="…about a plan"
        subtitle={!plan ? 'Needs a plan' : fired === 'plan' ? `Opening ${plan.title} in 3 s…` : `Opens ${plan.title}, 3 s from now`}
        onPress={plan ? () => pretend('plan', { planId: plan.id }) : undefined}
        chevron={!!plan}
      />
      <Row
        title="…about a plan that's gone"
        subtitle={fired === 'gone' ? 'Home + toast in 3 s…' : 'Home + toast, 3 s from now'}
        onPress={() => pretend('gone', { planId: NOBODY })}
      />
    </>
  );
}


// For "my event isn't showing up": is it even in the phone's calendar storage, which is all den. can read?
function PhoneCalendarRow() {
  const { userId } = useSession();
  const [checking, setChecking] = useState(false);
  const check = async () => {
    if (!userId) return;
    setChecking(true);
    const sources = await loadSources(userId);
    const modes = new Map((sources ?? []).map((s) => [s.calendar_key, s.mode as string]));
    const report = await describePhoneCalendars(modes, new Date());
    setChecking(false);
    Alert.alert("Your phone's calendar", sources ? report : `Couldn't load den.'s list.\n\n${report}`);
  };
  return (
    <Row
      title="What's on my phone's calendar?"
      subtitle={checking ? 'Looking…' : 'Today and tomorrow, as den. gets them'}
      onPress={checking ? undefined : () => void check()}
    />
  );
}

// It can't switch notifications back off: no app can take back its own permission. So if pings are
// already allowed, the card stays hidden even after a reset (turn them off in the phone's settings).
function ResetPingsCardRow() {
  const [done, setDone] = useState(false);
  return (
    <Row
      title="Reset pings card"
      subtitle={done ? "Cleared. It's back on Home if pings are off." : 'Forget every "Not now"'}
      onPress={() => {
        resetPingsCard();
        setDone(true);
      }}
    />
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: space.xl,
    gap: space.xl,
  },
  sectionGap: {
    gap: space.sm,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    padding: 20,
    borderRadius: radius.cardLg,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  profileText: {
    flex: 1,
    gap: 2,
  },
  profileName: {
    fontFamily: fonts.extraBold,
    fontSize: 20,
    letterSpacing: -0.3,
    color: colors.text,
  },
  profileSub: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textMuted,
  },
  footer: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: space.sm,
  },
});
