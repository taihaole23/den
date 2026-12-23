// Settings → Help and feedback: "help."
//
//   - say something: feedback and bug reports. Each opens an email to support, already started.
//   - someone being awful?: report a person (also an email), and how to mute them.
//   - or write yourself: the address. Tap to copy, for when there's no email app here.
//
// If the phone has no email app, the address is copied instead and a toast says so.
// See-through, like Settings → Profile (src/app/_layout.tsx).

import { Platform, StyleSheet, Text } from 'react-native';
import Animated from 'react-native-reanimated';
import * as Clipboard from 'expo-clipboard';

import { Group, Row, SectionLabel } from '../components/settings/SettingsList';
import { SubPage, enterAt } from '../components/settings/SubPage';
import { useToast } from '../components/Toast';
import { SUPPORT_EMAIL, emailSupport } from '../lib/support';
import { helpCopy as copy } from '../lib/supportCopy';
import type { EmailKind } from '../lib/supportCopy';
import { copyOnWeb } from '../lib/webClipboard';
import { colors, space, type } from '../theme';

const copyAddress = () =>
  Platform.OS === 'web' ? copyOnWeb(SUPPORT_EMAIL) : Clipboard.setStringAsync(SUPPORT_EMAIL).catch(() => false);

export default function HelpScreen() {
  const toast = useToast();

  const write = async (kind: EmailKind) => {
    if (await emailSupport(kind)) return;
    toast.show((await copyAddress()) ? copy.noMailApp : copy.nothingWorked(SUPPORT_EMAIL), { long: true });
  };
  const copyIt = async () => toast.show((await copyAddress()) ? copy.copied : copy.nothingWorked(SUPPORT_EMAIL));

  return (
    <SubPage title={copy.title} fallback="/settings" toast={toast.current}>
      <Animated.View entering={enterAt(60)}>
        <SectionLabel>{copy.talkLabel}</SectionLabel>
        <Group>
          <Row title={copy.feedbackTitle} subtitle={copy.feedbackSubtitle} onPress={() => write('feedback')} />
          <Row title={copy.bugTitle} subtitle={copy.bugSubtitle} onPress={() => write('bug')} />
        </Group>
      </Animated.View>

      <Animated.View entering={enterAt(120)}>
        <SectionLabel>{copy.peopleLabel}</SectionLabel>
        <Group>
          <Row title={copy.reportTitle} subtitle={copy.reportSubtitle} onPress={() => write('report')} />
        </Group>
        <Text style={styles.note}>{copy.muteNote}</Text>
      </Animated.View>

      <Animated.View entering={enterAt(180)}>
        <SectionLabel>{copy.addressLabel}</SectionLabel>
        <Group>
          <Row title={SUPPORT_EMAIL} subtitle={copy.footer} value="Copy" chevron={false} accessibilityHint={copy.copyHint} onPress={copyIt} />
        </Group>
      </Animated.View>
    </SubPage>
  );
}

const styles = StyleSheet.create({
  note: {
    ...type.caption,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
    marginTop: space.md,
    marginHorizontal: space.xs,
  },
});
