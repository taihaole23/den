// Top of each onboarding step:  ( < )      ▬ •
// A round white back button, with the step dots centred on the screen.

import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';

import { colors, radius, shadow } from '../../theme';
import { PressableScale } from '../PressableScale';
import { StepDots } from './StepDots';

const BUTTON = 48;

type Props = {
  // Leave both out for no dots (e.g. the Invite screen, after the numbered steps).
  step?: number; // 0-based
  count?: number;
  onBack?: () => void; // instead of going to the previous step (e.g. Invite → Home)
};

export function OnboardingHeader({ step, count, onBack }: Props) {
  const router = useRouter();

  // Back to the previous step. If there isn't one (e.g. the browser page was
  // refreshed mid-onboarding), go to the welcome screen instead.
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/onboarding');
  };

  return (
    <View style={styles.row}>
      <PressableScale
        style={styles.back}
        onPress={onBack ?? goBack}
        accessibilityRole="button"
        accessibilityLabel="Back"
        hitSlop={8}
      >
        <ChevronLeft size={24} color={colors.text} strokeWidth={2.2} />
      </PressableScale>

      {/* Absolutely placed so the dots sit in the middle of the screen, not the space left over. */}
      {step !== undefined && count !== undefined && (
        <View style={[StyleSheet.absoluteFill, styles.dots]} pointerEvents="none">
          <StepDots step={step} count={count} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    height: BUTTON,
    justifyContent: 'center',
  },
  back: {
    width: BUTTON,
    height: BUTTON,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.floating,
  },
  dots: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
