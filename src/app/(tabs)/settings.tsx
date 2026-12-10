// Settings (design/Settings extended.png). Scrolls, top to bottom:
//
//   - Profile card: me, as roommates see me. Opens Settings → Profile ("you.", src/app/profile.tsx).
//   - your suite: its name (the owner can rename it: SuiteNameRow), everyone in it, Invite
//     (opens the same Invite sheet as Home's + menu), and "Hold to leave" (HoldToConfirmRow).
//   - notifications: greyed out, "coming soon", until push notifications exist.
//   - privacy: Location sharing → a stand-in page for now (src/app/location-sharing.tsx).
//   - feel: Haptics on/off (saved on this phone: src/lib/haptics.ts), and Motion, which follows
//     the phone's "reduce motion" setting (Reanimated does that by itself).
//   - account: Sign out, then Sign out everywhere (both tap twice: ConfirmRow).
//   - developer: only in development builds (__DEV__), never in a release build.
//
// Leaving and signing out don't navigate anywhere themselves: the tabs notice you're in no
// suite (→ Find your suite) or signed out (→ Welcome) and go there (src/app/(tabs)/_layout.tsx).
//
// Like every tab, this one is built when the app opens (lazy: false), so its entrance plays
// then, not each time you switch to it.

import { useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard'; // TODO(Part B): only PushTestRow uses this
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
import { Toggle } from '../../components/Toggle';
import { setFakeOffline, useFakeOffline } from '../../lib/devNetwork';
import * as Haptics from '../../lib/haptics';
import { getExpoPushToken } from '../../lib/push'; // TODO(Part B): only PushTestRow uses this
import { setHapticsEnabled, useHapticsEnabled } from '../../lib/haptics';
import type { Member } from '../../lib/members';
import { leaveCopy, leaveWarning } from '../../lib/suiteCopy';
import { useMyLocation } from '../../state/MyLocation';
import { useMyProfile, useMyStatus } from '../../state/MyStatus';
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

  return (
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
        <NotificationsSection />
      </Animated.View>

      <Animated.View entering={enter(160)}>
        <PrivacySection onLocation={() => router.push('/location-sharing')} />
      </Animated.View>

      <Animated.View entering={enter(200)}>
        <FeelSection />
      </Animated.View>

      <Animated.View entering={enter(240)}>
        <SectionLabel>account</SectionLabel>
        <View style={styles.sectionGap}>
          <SignOutRow />
          <SignOutEverywhereRow />
        </View>
      </Animated.View>

      {/* __DEV__ is false in a real release build, so this section never ships. */}
      {__DEV__ && (
        <Animated.View entering={enter(280)}>
          <DeveloperSection onRestartOnboarding={() => router.replace('/onboarding')} />
        </Animated.View>
      )}

      <Text style={styles.footer}>den. {Constants.expoConfig?.version ?? ''} · made in Waterloo</Text>
    </ScrollView>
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
        <Text style={styles.profileSub}>Profile · name, colour, email</Text>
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

// ─── notifications (coming soon) ──────────────────────────────────────────────
// Faded and untouchable until push notifications exist. The switches show "off", which is
// the truth: den. doesn't send any yet.
function NotificationsSection() {
  return (
    <View accessibilityState={{ disabled: true }}>
      <SectionLabel note="coming soon">notifications</SectionLabel>
      <View style={styles.comingSoon} pointerEvents="none">
        <Group>
          <Row
            title="Down to hang"
            subtitle="When a roommate's free"
            right={<Toggle value={false} onChange={() => {}} label="Down to hang notifications" disabled />}
          />
          <Row
            title="The list"
            subtitle="When something's added"
            right={<Toggle value={false} onChange={() => {}} label="List notifications" disabled />}
          />
        </Group>
      </View>
    </View>
  );
}

// ─── privacy ──────────────────────────────────────────────────────────────────
function PrivacySection({ onLocation }: { onLocation: () => void }) {
  const { sharing } = useMyLocation();
  return (
    <View>
      <SectionLabel>privacy</SectionLabel>
      <Group>
        <Row
          title="Location sharing"
          subtitle="Only your suite can see it"
          value={sharing ? 'On' : 'Off'}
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
        {/* Replace (not push): onboarding takes over the whole app, like it will for a new user. */}
        <Row title="Restart onboarding" subtitle="See the welcome screens again" onPress={onRestartOnboarding} />
        {/* TODO(Part B): remove this row. Temporary, for testing pings with scripts/push-test.ps1. */}
        <PushTestRow />
      </Group>
    </View>
  );
}

// TODO(Part B): remove PushTestRow (and its expo-clipboard + push imports) once tokens are saved
// for real. Temporary: gets this phone's push token, shows it and copies it, so it can be pasted
// into scripts/push-test.ps1 -To. Lives inside the developer section, so __DEV__ only.
const pushTestMessages = {
  web: 'Push only works on the phone',
  denied: 'Notifications are off for den. in your phone settings',
  'no-project': 'No EAS project id in app.json',
  failed: "Couldn't get a token. Online?",
} as const;

function PushTestRow() {
  const [subtitle, setSubtitle] = useState('Get this phone’s push token and copy it');
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    setSubtitle('Getting the token…');
    const result = await getExpoPushToken();
    if (result.ok) {
      await Clipboard.setStringAsync(result.token);
      console.log('[push] token:', result.token);
      setSubtitle(`Copied: ${result.token}`);
    } else {
      setSubtitle(pushTestMessages[result.reason]);
    }
    setBusy(false);
  };

  return <Row title="Push test" subtitle={subtitle} onPress={busy ? undefined : run} chevron={!busy} />;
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
  comingSoon: {
    opacity: 0.45,
  },
  footer: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: space.sm,
  },
});
