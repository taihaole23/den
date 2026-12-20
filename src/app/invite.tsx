// Invite: "invite to Suite 4B." — opened from Home's + menu ("Invite a roommate").
// The same bottom sheet as Change Status (slides up, swipe down or X to close),
// holding the same InvitePanel as the onboarding Invite screen: QR, code + Copy,
// Share, and who's in the suite with one empty seat waiting.
// The owner also gets a tap-twice "New code" pill (reset_suite_code, via Suite.tsx).

import { useEffect, useRef } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { X } from 'lucide-react-native';

import { InvitePanel } from '../components/invite/InvitePanel';
import { PressableScale } from '../components/PressableScale';
import { Sheet, SheetScrollView } from '../components/Sheet';
import type { SheetHandle } from '../components/Sheet';
import { useMyProfile } from '../state/MyStatus';
import { useSession } from '../state/Session';
import { newCodeCopy } from '../lib/suiteCopy';
import { useSuite } from '../state/Suite';
import { colors, fonts, radius, shadow, space, type } from '../theme';

export default function InviteSheetScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const sheet = useRef<SheetHandle>(null);
  const { me } = useMyProfile();
  const { suite, members, resetCode } = useSuite();
  const { userId } = useSession();
  const isOwner = members?.find((m) => m.id === userId)?.role === 'owner';

  const newCode = async () => {
    const result = await resetCode();
    if (!result.ok) return newCodeCopy.problems[result.reason];
  };
  // Me first (with my name as I see it), then everyone else in joining order.
  const roommates = (members ?? []).filter((m) => m.id !== userId);

  // Leave once the sheet has slid away. If there's nothing to go back to
  // (e.g. the page was refreshed in a browser), go Home instead.
  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const close = () => sheet.current?.close();

  // Android back button: slide the sheet away instead of vanishing instantly.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      sheet.current?.close();
      return true; // "we handled it"
    });
    return () => sub.remove();
  }, []);

  return (
    <Sheet ref={sheet} onClosed={leave}>
      {/* Scrolls only on a phone too short to show it all. */}
      <SheetScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + space.lg }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={type.title}>invite to {suite.name}.</Text>
            <Text style={styles.subtitle}>Scan, copy, or send the link.</Text>
          </View>
          <PressableScale
            onPress={close}
            style={styles.closeButton}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <X size={24} color={colors.text} strokeWidth={2.2} />
          </PressableScale>
        </View>

        {/* No fade-ins here: the sheet sliding up is the entrance. The QR still draws in. */}
        <InvitePanel
          suite={suite}
          members={[me, ...roommates]}
          emptySeats={1}
          enterDelay={null}
          onNewCode={isOwner ? newCode : undefined}
        />
      </SheetScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  body: {
    paddingHorizontal: space.lg + 4,
    gap: space.lg + 4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
    marginTop: space.sm,
  },
  headerText: {
    flex: 1,
    gap: space.xs,
  },
  subtitle: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textMuted,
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
});
