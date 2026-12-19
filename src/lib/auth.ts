// Sign-in: a one-time email code (Supabase "email OTP"), or Google (further down).
//
//   1. sendCode(email)        → Supabase emails a 6-digit code (and makes the account
//                                the first time it sees that email).
//   2. checkCode(email, code) → if it matches, you're signed in. The session is saved
//                                by src/lib/supabase.ts, so you stay signed in.
//
// Both return a plain result the screens can switch on, so no screen ever shows a
// raw Supabase error. Friendly words for each result live in src/lib/authCopy.ts.

import { isAuthApiError, isAuthRetryableFetchError, isAuthSessionMissingError } from '@supabase/supabase-js';

import { startGoogleSignIn } from './googleSignIn';
import { supabase } from './supabase';

// How many digits our codes have. This is a per-project Supabase setting
// (Authentication → Sign In / Providers → Email → "Email OTP Length"), and
// den-dev's is 6. If you ever change it there, change it here too.
export const EMAIL_CODE_LENGTH = 6;

// Supabase only lets you ask for a new code once every 60 seconds.
export const RESEND_SECONDS = 60;

export type SendResult =
  | { ok: true }
  | { ok: false; reason: 'tooSoon'; waitSeconds: number } // the 60-second rule
  | { ok: false; reason: 'hourlyLimit' } // the project's emails-per-hour cap
  | { ok: false; reason: 'tooManyTries' } // too many requests from this device
  | { ok: false; reason: 'badEmail' }
  | { ok: false; reason: 'notAllowed' } // built-in email sender only mails the team
  | { ok: false; reason: 'offline' }
  | { ok: false; reason: 'unknown' };

export type CheckResult =
  | { ok: true }
  | { ok: false; reason: 'wrong' } // wrong code, or one that has expired
  | { ok: false; reason: 'tooManyTries' }
  | { ok: false; reason: 'offline' }
  | { ok: false; reason: 'unknown' };

export async function sendCode(email: string): Promise<SendResult> {
  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim().toLowerCase(),
    options: { shouldCreateUser: true }, // new email = new account (the default, written out)
  });
  if (!error) return { ok: true };
  return readSendError(error, 'sendCode');
}

// Turns a "couldn't send the email" error into one of our plain reasons.
// Shared by sign-in (sendCode) and changing your email (startEmailChange), because
// Supabase uses the same error codes for both.
function readSendError(error: unknown, where: string): Extract<SendResult, { ok: false }> {
  if (isAuthRetryableFetchError(error)) return { ok: false, reason: 'offline' };
  if (!isAuthApiError(error)) return { ok: false, reason: 'unknown' };

  switch (error.code) {
    case 'over_email_send_rate_limit': {
      // Supabase uses this same code for two different limits: "wait N seconds"
      // (per person) and "too many emails this hour" (whole project). The only way
      // to tell them apart is the message, e.g. "...only request this after 42 seconds."
      // If Supabase ever rewords it, we fall back to the hourly message, which is still true-ish.
      const seconds = error.message.match(/after (\d+) seconds?/)?.[1];
      if (seconds) return { ok: false, reason: 'tooSoon', waitSeconds: Number(seconds) };
      return { ok: false, reason: 'hourlyLimit' };
    }
    case 'over_request_rate_limit':
      return { ok: false, reason: 'tooManyTries' };
    case 'email_address_invalid':
    case 'validation_failed':
      return { ok: false, reason: 'badEmail' };
    case 'email_address_not_authorized':
      return { ok: false, reason: 'notAllowed' };
    default:
      if (__DEV__) console.warn(`[den] ${where} failed:`, error.code, error.message);
      return { ok: false, reason: 'unknown' };
  }
}

export async function checkCode(email: string, code: string): Promise<CheckResult> {
  const { error } = await supabase.auth.verifyOtp({
    email: email.trim().toLowerCase(),
    token: code,
    type: 'email',
  });
  if (!error) return { ok: true };
  return readCheckError(error, 'checkCode');
}

// Turns a "that code didn't work" error into one of our plain reasons (sign-in and email change).
function readCheckError(error: unknown, where: string): Extract<CheckResult, { ok: false }> {
  if (isAuthRetryableFetchError(error)) return { ok: false, reason: 'offline' };
  if (!isAuthApiError(error)) return { ok: false, reason: 'unknown' };

  // Supabase answers a wrong code and an expired code the same way:
  // "otp_expired" ("Token has expired or is invalid"), status 403.
  if (error.code === 'otp_expired' || error.status === 403) return { ok: false, reason: 'wrong' };
  if (error.code === 'over_request_rate_limit' || error.status === 429) {
    return { ok: false, reason: 'tooManyTries' };
  }
  if (__DEV__) console.warn(`[den] ${where} failed:`, error.code, error.message);
  return { ok: false, reason: 'unknown' };
}

// ─── Changing your email (Settings → Profile → Email → Change) ───
//
//   1. startEmailChange(new)         → Supabase emails a 6-digit code to the NEW address only.
//                                       Nothing changes yet: you still sign in with the old one.
//   2. confirmEmailChange(new, code) → if it matches, your email switches straight away and
//                                       Supabase hands back a fresh session (you stay signed in).
//
// "Only the new address gets a code" is because "Secure email change" is OFF for den-dev
// (Authentication → Sign In / Providers → Email). With it on, the old address would get a
// second code and both would be needed. See docs/TECH-NOTES.md for why it's off for now.
// The email uses the "Change email address" template (supabase/email-templates/change-email.html).

export type ChangeEmailResult =
  | SendResult
  | { ok: false; reason: 'sameEmail' } // that's already your email
  | { ok: false; reason: 'taken' } // another den. account uses it
  | { ok: false; reason: 'signedOut' }; // no session (say, it expired)

export async function startEmailChange(newEmail: string, currentEmail: string | null): Promise<ChangeEmailResult> {
  const email = newEmail.trim().toLowerCase();
  // Supabase says "OK" to your current email but sends nothing, so we catch it here.
  if (currentEmail && email === currentEmail.trim().toLowerCase()) return { ok: false, reason: 'sameEmail' };

  const { error } = await supabase.auth.updateUser({ email });
  if (!error) return { ok: true };

  if (isAuthSessionMissingError(error)) return { ok: false, reason: 'signedOut' };
  if (isAuthApiError(error) && error.code === 'email_exists') return { ok: false, reason: 'taken' };
  return readSendError(error, 'startEmailChange');
}

// `email` is the NEW address. (Supabase finds the change by the code; the email is a safety check.)
export async function confirmEmailChange(newEmail: string, code: string): Promise<CheckResult> {
  const { error } = await supabase.auth.verifyOtp({
    email: newEmail.trim().toLowerCase(),
    token: code,
    type: 'email_change',
  });
  if (!error) return { ok: true };
  return readCheckError(error, 'confirmEmailChange');
}

// ─── Google sign-in (Welcome → "Continue with Google") ───
//
// One function for every screen. Which way it goes depends on where den. is running, and
// the bundler picks the right file by itself (like DenMap.tsx / DenMap.web.tsx):
//
//   phone (googleSignIn.ts)     → Android's own "choose an account" sheet hands us a Google
//                                  ID token, and Supabase's signInWithIdToken swaps it for a
//                                  den. session. You never leave the app.
//   web   (googleSignIn.web.ts) → Supabase's redirect sign-in: the page goes to Google, then
//                                  comes back to where you started, signed in.
//
// Same Gmail as an existing email-code account? Supabase links them into ONE account, because
// Google vouches that the email is verified. See "Google sign-in" in docs/TECH-NOTES.md.

export type GoogleProblem =
  | 'cancelled' // closed the account picker / pressed back on Google's page: not an error
  | 'busy' // a sign-in is already open (double tap): just ignore it
  | 'noPlayServices' // the phone has no (or too old) Google Play services
  | 'offline'
  | 'notSetUp' // client ID missing, or Google Cloud doesn't recognise this app (DEVELOPER_ERROR)
  | 'unknown';

export type GoogleResult =
  | { ok: true; via: 'here'; firstName: string | null } // signed in, still on this screen (phone)
  | { ok: true; via: 'redirect' } // web: the page is off to Google and will come back signed in
  | { ok: false; reason: GoogleProblem };

export { finishGoogleRedirect, signOutOfGoogle } from './googleSignIn';

// The first name Google gave us on this phone, kept just long enough for the Profile step
// to offer it. (Web gets it from the account instead: see suggestedFirstName.)
let googleFirstName: string | null = null;

export async function signInWithGoogle(): Promise<GoogleResult> {
  const result = await startGoogleSignIn();
  if (result.ok && result.via === 'here') googleFirstName = result.firstName;
  return result;
}

// A name to start the Profile step with: Google's first name, if you signed in with Google.
// Only the name: den. never copies your Google photo. (Supabase does keep the photo's link in
// your login's details, like it does for every Google sign-in; den. just doesn't use it.)
export async function suggestedFirstName(): Promise<string | null> {
  if (googleFirstName) return googleFirstName;
  // Web (or the app restarted): read it from the account. Google's sign-in gives Supabase
  // `given_name` on some paths and only the full `name` on others, so we try both.
  const { data } = await supabase.auth.getSession();
  const meta = data.session?.user.user_metadata ?? {};
  const given = typeof meta.given_name === 'string' ? meta.given_name : null;
  const full = typeof meta.full_name === 'string' ? meta.full_name : typeof meta.name === 'string' ? meta.name : null;
  const first = (given ?? full?.split(/\s+/)[0] ?? '').trim();
  return first || null;
}

// Rough "does this look like an email?" check, just to light up the button.
// Supabase does the real check.
export const looksLikeEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
