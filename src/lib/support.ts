// Getting out of the app for help: den.'s web pages, and emails to support.
//
//   openPage(PRIVACY_URL)                 → opens the page in the browser
//   await emailSupport('feedback')        → opens the email app with a draft to den.
//
// Emails carry one line about the app and phone, because "it's broken" is hard to fix without it.
// It's in the draft, in plain sight, so it can be deleted before sending.

import { Linking, Platform } from 'react-native';
import Constants from 'expo-constants';

import { emailCopy } from './supportCopy';
import type { EmailKind } from './supportCopy';

export const SUPPORT_EMAIL = 'support@ericzhong.ca';
export const PRIVACY_URL = 'https://den.ericzhong.ca/privacy';
export const TERMS_URL = 'https://den.ericzhong.ca/terms';

// true = it opened (or, on web, we asked the browser to: it never tells us more).
export async function openPage(url: string): Promise<boolean> {
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false; // no browser: very rare
  }
}

// "den. 1.0.0 · Android 15 · Pixel 8"
export function aboutThisDevice(): string {
  const app = `den. ${Constants.expoConfig?.version ?? '?'}`;
  if (Platform.OS === 'android') {
    const { Release, Model } = Platform.constants;
    return `${app} · Android ${Release} · ${Model}`;
  }
  if (Platform.OS === 'web') return `${app} · web · ${navigator.userAgent}`;
  return `${app} · ${Platform.OS} ${Platform.Version}`;
}

export async function emailSupport(kind: EmailKind): Promise<boolean> {
  const { subject, prompt } = emailCopy[kind];
  const body = `${prompt}\n\n\n\n(${aboutThisDevice()})`;
  const url = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  if (Platform.OS === 'web') {
    window.location.href = url; // Linking would open an empty tab first
    return true;
  }
  return openPage(url); // false = no email app on this phone
}
