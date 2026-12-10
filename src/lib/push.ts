// Push notifications, on the phone's side (Part A5: test only, nothing saved yet).
//
//   - startPush(): called once when den. opens (src/app/_layout.tsx). Makes the Android
//     notification channel, says "show pings even while den. is open", and listens for taps.
//   - getExpoPushToken(): asks permission if needed, then gets this phone's push address
//     ("ExponentPushToken[…]"). Not saved anywhere yet: that's Part B.
//
// Checked against the expo-notifications SDK 58 docs and its installed types (58.1.11).
// Push only exists on the phone, so on web every function here does nothing.

import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
// Named on its own: ESLint's import/namespace rule can't see this enum through Notifications.*
// (a false alarm; TypeScript and the runtime both find it).
import { AndroidImportance } from 'expo-notifications';

const isPhone = Platform.OS !== 'web';

// The channel every status ping goes to. It must match:
//   - app.json's expo-notifications "defaultChannel" ("status"), and
//   - the channelId the server sends (scripts/push-test.ps1, later the send-pings function).
// A ping sent to a channel that doesn't exist on the phone yet is NOT shown (Expo's docs).
export const STATUS_CHANNEL = 'status';

// Android won't let an app change a channel's importance, sound or light after creating it (only
// its name and description), so these settings have to be right the first time.
async function ensureChannels() {
  if (Platform.OS !== 'android') return; // channels are Android-only
  await Notifications.setNotificationChannelAsync(STATUS_CHANNEL, {
    name: 'Roommate statuses', // what people see in Android's notification settings
    importance: AndroidImportance.DEFAULT, // sound + shade, no pop-up banner
    lightColor: '#3DBE6A', // Home green, for phones that still have a notification light
  });
}

// Print what a tapped notification carried. Part B will open that roommate's page instead.
function logTap(response: Notifications.NotificationResponse) {
  console.log('[push] tapped, data:', response.notification.request.content.data);
}

let started = false;

export function startPush() {
  if (!isPhone || started) return;
  started = true; // once per app launch, even if the root layout renders again

  // Made right away, not after the permission card: on Android 13+ the permission prompt won't
  // even appear until a channel exists, and pings to a missing channel are dropped.
  ensureChannels().catch((e) => console.warn('[push] could not create channels', e));

  // While den. is open, Android would otherwise hide incoming pings. Show them in the
  // notification shade and the list, with the channel's sound. (shouldShowAlert is the old,
  // deprecated name; SDK 58 uses shouldShowBanner + shouldShowList.)
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false, // iOS only
    }),
  });

  // A tap that opened den. from fully closed may happen before this listener exists, so
  // check for it once as well.
  const coldStartTap = Notifications.getLastNotificationResponse();
  if (coldStartTap) logTap(coldStartTap);
  // Lives as long as the app, so it's never removed.
  Notifications.addNotificationResponseReceivedListener(logTap);
}

export type PushTokenResult =
  | { ok: true; token: string }
  | { ok: false; reason: 'web' | 'denied' | 'no-project' | 'failed' };

export async function getExpoPushToken(): Promise<PushTokenResult> {
  if (!isPhone) return { ok: false, reason: 'web' };
  try {
    await ensureChannels(); // again, just in case: harmless if it already exists

    let { granted, canAskAgain } = await Notifications.getPermissionsAsync();
    if (!granted && canAskAgain) {
      ({ granted } = await Notifications.requestPermissionsAsync());
    }
    if (!granted) return { ok: false, reason: 'denied' };

    // The EAS project id from app.json (extra.eas.projectId), the way Expo's docs read it.
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return { ok: false, reason: 'no-project' };

    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    return { ok: true, token: data };
  } catch (e) {
    // e.g. no internet: getting a token talks to Expo's servers.
    console.warn('[push] could not get a push token', e);
    return { ok: false, reason: 'failed' };
  }
}
