// Push notifications, on the phone's side.
//
//   - startPush(): called once when den. opens (src/app/_layout.tsx). Makes the Android
//     notification channels (status pings, pokes, plans, and silent ones), says "show pings even while den. is open", listens for taps
//     (remembered as the "waiting tap" for PingTapOpener), and clears old pings from the shade.
//   - getExpoPushToken({ ask }): gets this phone's push address ("ExponentPushToken[…]"),
//     asking permission first only if `ask` is true.
//   - checkPushPermission() / askPushPermission(): for the "know who's home." card on Home
//     (src/components/home/PingsCard.tsx). Only askPushPermission() ever shows Android's prompt.
//   - savePushToken(): "this phone is mine" → the database (0017_push_tokens.sql). Runs every
//     time a signed-in person opens den. (src/state/Session.tsx), and right after the card gets a
//     yes. Never asks permission.
//   - forgetThisPhonesPushToken() / forgetAllMyPushTokens(): run BEFORE signing out, so a
//     signed-out phone stops getting pings.
//
// Checked against the expo-notifications SDK 58 docs and its installed types (58.1.11).
// Push only exists on the phone, so on web every function here does nothing (except the dev-only
// pretendPingTap, so tapping a ping can be tried in the browser).

import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
// Named on its own: ESLint's import/namespace rule can't see this enum through Notifications.*
// (a false alarm; TypeScript and the runtime both find it).
import { AndroidImportance } from 'expo-notifications';

import { supabase } from './supabase';

const isPhone = Platform.OS !== 'web';

// The channel every status ping goes to. It must match:
//   - app.json's expo-notifications "defaultChannel" ("status"), and
//   - the channelId the server sends (scripts/push-test.ps1, later the send-pings function).
// A ping sent to a channel that doesn't exist on the phone yet is NOT shown (Expo's docs).
export const STATUS_CHANNEL = 'status';

// Pokes (2026-12-18): two channels, because Android takes sound and pop-ups from the CHANNEL, not
// from the message. The poke function (supabase/functions/poke) picks one per poke:
//   - "pokes": loud (sound + pop-up). Sent at high priority.
//   - "pokes-quiet": silent, shade only. Used when you're quiet (asleep with Sleep time on, or in
//     your quiet hours: private.is_quiet_now in 0025), so a poke never wakes anyone.
// People can turn either off in Android's own notification settings for den.
export const POKE_CHANNEL = 'pokes';
export const POKE_QUIET_CHANNEL = 'pokes-quiet';

// Plans (2026-12-22): a loud channel of their own. While you're quiet they share "pokes-quiet"
// (supabase/functions/send-pings/planPings.ts): older versions of den. already have that one, and a
// ping for a channel the phone doesn't have falls back to a LOUD one.
export const PLANS_CHANNEL = 'plans';

// Android won't let an app change a channel's importance, sound or light after creating it (only
// its name and description), so these settings have to be right the first time.
async function ensureChannels() {
  if (Platform.OS !== 'android') return; // channels are Android-only
  await Notifications.setNotificationChannelAsync(STATUS_CHANNEL, {
    name: 'Roommate statuses', // what people see in Android's notification settings
    importance: AndroidImportance.DEFAULT, // sound + shade, no pop-up banner
    lightColor: '#3DBE6A', // Home green, for phones that still have a notification light
  });
  await Notifications.setNotificationChannelAsync(POKE_CHANNEL, {
    name: 'Pokes',
    description: 'When a roommate pokes you.',
    importance: AndroidImportance.HIGH, // sound + pop-up banner
    lightColor: '#FF7A59', // Down-to-hang coral
  });
  await Notifications.setNotificationChannelAsync(POKE_QUIET_CHANNEL, {
    name: 'Pokes and plans while you sleep', // was "Pokes while you sleep": a new name reaches phones that have it
    description: "Pokes and plans that arrive while you're asleep or in quiet hours. Silent.",
    importance: AndroidImportance.LOW, // shade only: no sound, no pop-up
    sound: null,
    enableVibrate: false,
  });
  await Notifications.setNotificationChannelAsync(PLANS_CHANNEL, {
    name: 'Plans',
    description: "When you're asked to a plan, it changes, or someone answers yours.",
    importance: AndroidImportance.HIGH, // sound + pop-up banner
    lightColor: '#FF7A59', // Down-to-hang coral, like a ticket that's waiting for an answer
  });
}

// ─── tapping a ping (step B5) ─────────────────────────────────────────────────
//
// A tap is only *remembered* here, as the "waiting tap". It's opened by PingTapOpener
// (src/components/PingTapOpener.tsx), which lives inside the tabs, so it only runs once you're
// signed in, set up, and your roommates have loaded. A tap that opens den. from fully closed
// arrives long before any of that, which is why it waits here instead of moving screens itself.
//
// Never trust what a ping says. Since B6 only our server can send one (Expo refuses sends without
// our access token), but these checks stay as a second lock: only the shape is checked here, and
// the opener only ever opens a person in your own suite, or a plan you're in.

// A person's page, or a plan.
export type PingTap = { userId: string } | { planId: string };

// What a ping opens. Status and poke: that person's page (who changed, or who poked). Plan: the plan.
function tapFrom(data: Record<string, unknown> | undefined): PingTap | null {
  const id = (value: unknown) => (typeof value === 'string' && UUID.test(value) ? value : null);
  if (data?.type === 'plan') {
    const planId = id(data.planId);
    return planId ? { planId } : null;
  }
  if (data?.type === 'status' || data?.type === 'poke') {
    const userId = id(data.userId);
    return userId ? { userId } : null;
  }
  return null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let waitingTap: PingTap | null = null;
const tapListeners = new Set<() => void>();

function setWaitingTap(tap: PingTap | null) {
  waitingTap = tap;
  tapListeners.forEach((listener) => listener());
}

// For useSyncExternalStore in PingTapOpener: "tell me when the waiting tap changes".
export function subscribeToPingTaps(listener: () => void) {
  tapListeners.add(listener);
  return () => {
    tapListeners.delete(listener);
  };
}
export const getWaitingPingTap = () => waitingTap;

// Called once the tap has been dealt with (opened, or not possible). Also by the tabs when
// you're signed out, so a tap never opens a page after you sign in later.
export function dropPingTap() {
  if (waitingTap) setWaitingTap(null);
}

// Development only (Settings → developer): act as if a ping had just been tapped, `afterMs` from
// now, so you have time to open a sheet or switch tabs first. Works on web too.
export function pretendPingTap(tap: PingTap, afterMs: number) {
  if (!__DEV__) return;
  setTimeout(() => setWaitingTap(tap), afterMs);
}

function onTap(response: Notifications.NotificationResponse) {
  // Android also remembers the last tap across reloads (e.g. after an over-the-air update), and
  // would hand it over again. Forget it now that we have it, so it's only ever opened once.
  Notifications.clearLastNotificationResponse();
  // Only a plain tap on the ping itself (no action buttons exist yet, but they'd come through here too).
  if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;

  const data = response.notification.request.content.data;
  if (__DEV__) console.log('[push] tapped, data:', data);
  const tap = tapFrom(data);
  if (!tap) return;
  // Signed out (e.g. den. was open on the sign-in screens)? Ignore it, so it doesn't open a page
  // later, right after you sign in. getSession() reads the phone's saved sign-in; no internet needed.
  supabase.auth
    .getSession()
    .then(({ data: { session } }) => {
      if (session) setWaitingTap(tap);
    })
    .catch(() => {});
}

// ─── tidying the shade ────────────────────────────────────────────────────────

// Each time den. opens or comes back to the front: clear its status pings from the notification
// shade. Home shows everyone's live status, so "Jordan's home." from 3 hours ago is just stale.
// Only status pings: pokes and plans stay until you've seen them (or swipe them away).
async function clearOldPings() {
  try {
    const shown = await Notifications.getPresentedNotificationsAsync();
    await Promise.all(
      shown
        .filter((n) => n.request.content.data?.type === 'status')
        .map((n) => Notifications.dismissNotificationAsync(n.request.identifier))
    );
  } catch (e) {
    if (__DEV__) console.warn('[push] could not clear old pings', e);
  }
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
  if (coldStartTap) onTap(coldStartTap);
  // Lives as long as the app, so it's never removed.
  Notifications.addNotificationResponseReceivedListener(onTap);

  // Tidy the shade now, and every time den. comes back to the front (also lives as long as the app).
  clearOldPings();
  AppState.addEventListener('change', (state) => {
    if (state === 'active') clearOldPings();
  });
}

export type PushTokenResult =
  | { ok: true; token: string }
  | { ok: false; reason: 'web' | 'denied' | 'no-project' | 'failed' };

// ask: false = only if notifications are already allowed; never shows the phone's prompt.
// (The card on Home asks with askPushPermission() instead, then calls savePushToken().)
export async function getExpoPushToken({ ask }: { ask: boolean }): Promise<PushTokenResult> {
  if (!isPhone) return { ok: false, reason: 'web' };
  try {
    await ensureChannels(); // again, just in case: harmless if it already exists

    let { granted, canAskAgain } = await Notifications.getPermissionsAsync();
    if (!granted && canAskAgain && ask) {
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

// ─── permission, for the "know who's home." card (step B2) ────────────────────

// What the card needs to know about this phone:
//   granted     → pings are allowed
//   ask         → not allowed yet, and Android will still show its "Allow notifications?" prompt
//   blocked     → not allowed, and Android won't ask again (said no twice, or turned off in settings):
//                 only the phone's settings can turn them on now
//   unavailable → web, or the check itself failed: show nothing
export type PushPermission = 'granted' | 'ask' | 'blocked' | 'unavailable';

function toPermission({ granted, canAskAgain }: Notifications.NotificationPermissionsStatus): PushPermission {
  if (granted) return 'granted';
  return canAskAgain ? 'ask' : 'blocked';
}

// Just looks. Never shows anything (the docs: "There is no user-facing effect of calling this").
export async function checkPushPermission(): Promise<PushPermission> {
  if (!isPhone) return 'unavailable';
  try {
    return toPermission(await Notifications.getPermissionsAsync());
  } catch {
    return 'unavailable';
  }
}

// Shows Android's "Allow den. to send you notifications?" prompt (if Android still allows asking),
// and says what the person chose. The channel must exist first, or Android 13+ shows no prompt.
export async function askPushPermission(): Promise<PushPermission> {
  if (!isPhone) return 'unavailable';
  try {
    await ensureChannels();
    return toPermission(await Notifications.requestPermissionsAsync());
  } catch (e) {
    console.warn('[push] could not ask for permission', e);
    return 'unavailable';
  }
}

// ─── saving and forgetting (step B1) ──────────────────────────────────────────

// The token this phone last saved, so signing out knows which one to forget without asking
// Expo's servers again. Starts with "den.", so the sign-out clean-up (clearDeviceCache)
// wipes it along with everything else.
const SAVED_TOKEN_KEY = 'den.pushToken';

// Not awaited by anyone, and never shows anything: if it fails (offline, permission not
// given yet), it simply tries again next time den. opens.
export async function savePushToken() {
  const result = await getExpoPushToken({ ask: false });
  if (!result.ok) return; // web, or notifications not allowed (yet)

  const { error } = await supabase.rpc('save_push_token', { new_token: result.token });
  if (error) {
    if (__DEV__) console.warn('[push] could not save the push token:', error.message);
    return;
  }
  await AsyncStorage.setItem(SAVED_TOKEN_KEY, result.token).catch(() => {});
}

// What signing out needs to know: did the database forget the token(s)?
//   ok        → go ahead and sign out
//   offline   → couldn't reach the server: stay signed in, so you can try again
//   signedOut → the session was already dead, so there's nothing we can do: sign out anyway
//   unknown   → something else went wrong
export type ForgetResult = 'ok' | 'offline' | 'signedOut' | 'unknown';

function forgetResult(error: { message: string } | null, status: number): ForgetResult {
  if (!error) return 'ok';
  if (status === 0) return 'offline'; // couldn't reach the server at all
  if (status === 401) return 'signedOut';
  if (__DEV__) console.warn('[push] could not forget push tokens:', error.message);
  return 'unknown';
}

// Normal sign-out: just this phone. If this phone never saved a token (web, notifications
// off), there's nothing to forget, so it's 'ok' straight away, even offline.
export async function forgetThisPhonesPushToken(): Promise<ForgetResult> {
  const token = await AsyncStorage.getItem(SAVED_TOKEN_KEY).catch(() => null);
  if (!token) return 'ok';
  const { error, status } = await supabase.rpc('forget_push_token', { old_token: token });
  return forgetResult(error, status);
}

// Sign out everywhere: every phone of mine, including ones that never told this phone
// their token. Always asks the server, even on web.
export async function forgetAllMyPushTokens(): Promise<ForgetResult> {
  const { error, status } = await supabase.rpc('forget_all_my_push_tokens');
  return forgetResult(error, status);
}
