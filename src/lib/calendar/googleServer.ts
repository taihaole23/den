// Google accounts connected on the website. den.'s server keeps Google's permission, locked, and hands
// out a pass that lasts about an hour (supabase/functions/google-calendar). With that pass, this device
// asks Google itself: the server never sees a calendar or an event.
// The Android app uses this too, for accounts you connected on the website.
//
//   connectOnServer(userId, swap)           → finish connecting, with the code Google just gave (googleReturn.web.ts)
//   askThroughServer(userId, email, question) → ask Google something about that account
//   disconnectOnServer(email)               → the server forgets it and tells Google. null = every account
//
// A pass is kept in memory only: never saved, never logged, gone when den. closes.

import { FunctionsFetchError } from '@supabase/supabase-js';

import { supabase } from '../supabase';
import { GoogleReadError, googleGet, type GoogleAnswer, type GoogleGet, type GoogleProblem } from './googleRead';

export type GoogleSwap = { code: string; verifier: string; redirect: string };
export type ServerProblem = GoogleProblem | 'expired' | 'noSuite' | 'full';

type Pass = { token: string; until: number };
type PassAnswer = { ok: true; email: string; accessToken: string; expiresIn: number } | { ok: false; reason: string };

const EARLY_MS = 2 * 60 * 1000; // get a new pass a bit before the old one runs out
const NOT_HERE_MS = 5 * 60 * 1000; // "not connected" / "not allowed" is remembered this long

const passes = new Map<string, Pass>();
const refused = new Map<string, { reason: GoogleProblem; until: number }>();
const keyOf = (userId: string, email: string) => `${userId} ${email}`; // two people can share a computer

export async function connectOnServer(userId: string, swap: GoogleSwap): Promise<{ ok: true; email: string } | { ok: false; reason: ServerProblem }> {
  const answer = await callServer<PassAnswer>({ action: 'connect', ...swap });
  if (!answer) return { ok: false, reason: 'offline' };
  if (!answer.ok) {
    const known = ['notAllowed', 'expired', 'noSuite', 'full'] as const;
    return { ok: false, reason: known.find((r) => r === answer.reason) ?? 'unknown' };
  }
  keep(userId, answer);
  return { ok: true, email: answer.email };
}

export async function askThroughServer<T>(userId: string, email: string, question: (get: GoogleGet) => Promise<T>): Promise<GoogleAnswer<T>> {
  try {
    try {
      return { ok: true, data: await question(googleGet(await getPass(userId, email))) };
    } catch (error) {
      if (!(error instanceof GoogleReadError) || error.problem !== 'notAllowed' || !passes.delete(keyOf(userId, email))) throw error;
      // Google turned a pass down that should still work: try once with a new one.
      return { ok: true, data: await question(googleGet(await getPass(userId, email))) };
    }
  } catch (error) {
    return { ok: false, reason: error instanceof GoogleReadError ? error.problem : 'unknown' };
  }
}

export async function disconnectOnServer(email: string | null): Promise<boolean> {
  const answer = await callServer<{ ok: boolean }>({ action: 'disconnect', email });
  if (!answer?.ok) return false;
  passes.clear();
  refused.clear();
  return true;
}

async function getPass(userId: string, email: string): Promise<string> {
  const key = keyOf(userId, email);
  const kept = passes.get(key);
  if (kept && kept.until > Date.now()) return kept.token;
  const no = refused.get(key);
  if (no && no.until > Date.now()) throw new GoogleReadError(no.reason);

  const answer = await callServer<PassAnswer>({ action: 'access', email });
  if (!answer) throw new GoogleReadError('offline');
  if (answer.ok) return keep(userId, answer);
  if (answer.reason !== 'notConnected' && answer.reason !== 'notAllowed') throw new GoogleReadError('unknown');
  refused.set(key, { reason: answer.reason, until: Date.now() + NOT_HERE_MS });
  throw new GoogleReadError(answer.reason);
}

function keep(userId: string, { email, accessToken, expiresIn }: Extract<PassAnswer, { ok: true }>): string {
  const key = keyOf(userId, email);
  refused.delete(key);
  passes.set(key, { token: accessToken, until: Date.now() + expiresIn * 1000 - EARLY_MS });
  return accessToken;
}

// null = den.'s server couldn't be reached, or had a problem of its own.
async function callServer<T>(body: Record<string, string | null>): Promise<T | null> {
  const { data, error } = await supabase.functions.invoke('google-calendar', { method: 'POST', body });
  if (!error && data) return data as T;
  if (__DEV__) console.warn('[den] google-calendar failed:', error instanceof FunctionsFetchError ? 'not reached' : 'server problem');
  return null;
}
