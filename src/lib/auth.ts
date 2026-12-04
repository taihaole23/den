// Sign-in with a one-time email code (Supabase "email OTP").
//
//   1. sendCode(email)        → Supabase emails a 6-digit code (and makes the account
//                                the first time it sees that email).
//   2. checkCode(email, code) → if it matches, you're signed in. The session is saved
//                                by src/lib/supabase.ts, so you stay signed in.
//
// Both return a plain result the screens can switch on, so no screen ever shows a
// raw Supabase error. Friendly words for each result live in src/lib/authCopy.ts.

import { isAuthApiError, isAuthRetryableFetchError } from '@supabase/supabase-js';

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
      if (__DEV__) console.warn('[den] sendCode failed:', error.code, error.message);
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

  if (isAuthRetryableFetchError(error)) return { ok: false, reason: 'offline' };
  if (!isAuthApiError(error)) return { ok: false, reason: 'unknown' };

  // Supabase answers a wrong code and an expired code the same way:
  // "otp_expired" ("Token has expired or is invalid"), status 403.
  if (error.code === 'otp_expired' || error.status === 403) return { ok: false, reason: 'wrong' };
  if (error.code === 'over_request_rate_limit' || error.status === 429) {
    return { ok: false, reason: 'tooManyTries' };
  }
  if (__DEV__) console.warn('[den] checkCode failed:', error.code, error.message);
  return { ok: false, reason: 'unknown' };
}

// Rough "does this look like an email?" check, just to light up the button.
// Supabase does the real check.
export const looksLikeEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
