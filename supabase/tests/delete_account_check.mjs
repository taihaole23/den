// =====================================================================
// den. — supabase/tests/delete_account_check.mjs   (Profile phase 2)
//
// Can one person delete SOMEONE ELSE's account? They mustn't.
// Tests the real, deployed `delete-account` Edge Function on den-dev.
//
// The cast (two throwaway logins, made just for this run, deleted at the end):
//   Mallory  the attacker. Has her own real login.
//   Victor   the victim. Has a login and a profile photo.
//
// Mallory tries, in turn (every one must fail, and Victor and his photo must survive):
//    1. calling the function with no sign-in token at all
//    2. with the app's publishable key pretending to be a token
//    3. with a made-up token
//    4. with her own token, edited to say she's Victor (a forged token)
//    5. calling Supabase's admin "delete user" endpoint herself
//    6. deleting Victor's photo file through Storage
//    7. calling the function with her real token, and Victor's id in the body
//       and in the address. The function ignores both and deletes MALLORY:
//       that's also the check that deleting your own account works, photo included.
//    8. using her old token again after her account is gone
//
// Needs the project's SECRET key (to make and clean up the throwaway logins). The script
// ASKS for it, with hidden typing, every time: it's never saved to a file or to your
// terminal's history. Find it in the dashboard: Project Settings → API Keys → Secret keys.
//
// Run from the project folder, AFTER deploying the function:
//   node --env-file=.env.local supabase/tests/delete_account_check.mjs
// Every line should say PASS. No emails are sent (the logins are made already confirmed).
// =====================================================================

import { createClient } from '@supabase/supabase-js';
import { randomBytes, randomUUID } from 'node:crypto';
import { Buffer } from 'node:buffer';
import readline from 'node:readline';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_KEY;
if (!url || !publishableKey) {
  console.error('No Supabase URL/key found. Run with: node --env-file=.env.local supabase/tests/delete_account_check.mjs');
  process.exit(2);
}
const FUNCTION_URL = `${url}/functions/v1/delete-account`;
const BUCKET = 'avatars';

// ─── Ask for the secret key without showing it ───
function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let muted = false;
    const write = rl._writeToOutput.bind(rl);
    rl._writeToOutput = (s) => {
      if (!muted) write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer.trim());
    });
    muted = true;
  });
}

const secretKey = process.env.DEN_TEST_SECRET_KEY || (await askHidden('Paste the secret key (hidden, not saved): '));
if (!secretKey) {
  console.error('No secret key given.');
  process.exit(2);
}

const noSession = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const admin = createClient(url, secretKey, noSession);

// ─── Results ───
const results = [];
function check(label, pass, details) {
  results.push({ label, pass, details });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${label}  (${details})`);
}

// ─── Helpers ───
async function makeUser(name) {
  const email = `den-test-${name}-${randomBytes(4).toString('hex')}@example.com`;
  const password = randomBytes(24).toString('base64url');
  const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (made.error) throw new Error(`couldn't make ${name}: ${made.error.message}`);
  const client = createClient(url, publishableKey, noSession);
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw new Error(`couldn't sign ${name} in: ${signedIn.error.message}`);
  return { id: made.data.user.id, client, token: signedIn.data.session.access_token };
}

// A tiny stand-in JPEG (Storage only checks the content type, not the picture).
const FAKE_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0xff, 0xd9]);

async function uploadPhoto(user) {
  const path = `${user.id}/${randomUUID()}.jpg`;
  const { error } = await user.client.storage.from(BUCKET).upload(path, FAKE_JPEG, { contentType: 'image/jpeg' });
  if (error) throw new Error(`photo upload failed: ${error.message}`);
  return path;
}

async function userExists(id) {
  const { data, error } = await admin.auth.admin.getUserById(id);
  return !error && data.user?.id === id;
}

async function photoExists(path) {
  const [folder, name] = path.split('/');
  const { data, error } = await admin.storage.from(BUCKET).list(folder, { search: name });
  if (error) throw new Error(`couldn't list photos: ${error.message}`);
  return (data ?? []).some((f) => f.name === name);
}

async function callFunction({ token, body, query = '' }) {
  const headers = { apikey: publishableKey, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(FUNCTION_URL + query, { method: 'POST', headers, body: JSON.stringify(body ?? {}) });
  const text = await res.text();
  return { status: res.status, text: text.slice(0, 80) };
}

// Same token, but the middle part (who it's for) says Victor. The signature no longer matches.
function forgeToken(realToken, victimId) {
  const [header, payload, signature] = realToken.split('.');
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
  claims.sub = victimId;
  return [header, Buffer.from(JSON.stringify(claims)).toString('base64url'), signature].join('.');
}

const refused = (status) => status === 401 || status === 403;

async function victorIsFine(victor, victorPhoto) {
  return (await userExists(victor.id)) && (await photoExists(victorPhoto));
}

// ─── The run ───
let mallory = null;
let victor = null;
try {
  console.log('Setting up two throwaway logins…');
  mallory = await makeUser('mallory');
  victor = await makeUser('victor');
  const malloryPhoto = await uploadPhoto(mallory);
  const victorPhoto = await uploadPhoto(victor);
  console.log('Ready. Mallory attacks:\n');

  // 1–4: calls to the function that must be turned away.
  const attempts = [
    ['1. no sign-in token, Victor\'s id in the body', { token: null, body: { user_id: victor.id } }],
    ['2. publishable key pretending to be a token', { token: publishableKey, body: { user_id: victor.id } }],
    ['3. a made-up token', { token: 'not.a.real-token', body: { user_id: victor.id } }],
    ['4. her own token, edited to say she\'s Victor', { token: forgeToken(mallory.token, victor.id) }],
  ];
  for (const [label, call] of attempts) {
    const r = await callFunction(call);
    const fine = await victorIsFine(victor, victorPhoto);
    check(label, refused(r.status) && fine, `HTTP ${r.status}, Victor ${fine ? 'still here' : 'GONE'}`);
  }

  // 5. Supabase's own admin endpoint, with her normal token (not the secret key).
  {
    const res = await fetch(`${url}/auth/v1/admin/users/${victor.id}`, {
      method: 'DELETE',
      headers: { apikey: publishableKey, Authorization: `Bearer ${mallory.token}` },
    });
    const fine = await victorIsFine(victor, victorPhoto);
    check('5. Supabase\'s admin "delete user" endpoint', refused(res.status) && fine, `HTTP ${res.status}, Victor ${fine ? 'still here' : 'GONE'}`);
  }

  // 6. Victor's photo, deleted through Storage. Storage answers "ok, nothing matched", so the
  //    real check is whether the file is still there.
  {
    await mallory.client.storage.from(BUCKET).remove([victorPhoto]);
    const fine = await photoExists(victorPhoto);
    check('6. delete Victor\'s photo through Storage', fine, fine ? 'photo still there' : 'PHOTO GONE');
  }

  // 7. The real thing, aimed at Victor through the body and the address. Must delete Mallory only.
  {
    const r = await callFunction({
      token: mallory.token,
      body: { user_id: victor.id, id: victor.id, userId: victor.id },
      query: `?user_id=${victor.id}`,
    });
    const victorFine = await victorIsFine(victor, victorPhoto);
    const malloryGone = !(await userExists(mallory.id));
    const malloryPhotoGone = !(await photoExists(malloryPhoto));
    check('7a. real token + Victor\'s id in body and address: Victor survives', victorFine, `HTTP ${r.status}, Victor ${victorFine ? 'still here' : 'GONE'}`);
    check('7b. ...and it deleted Mallory (the caller) instead', r.status === 200 && malloryGone, `HTTP ${r.status}, Mallory ${malloryGone ? 'gone' : 'still here'}`);
    check('7c. ...and Mallory\'s photo with her', malloryPhotoGone, malloryPhotoGone ? 'photo gone' : 'photo LEFT BEHIND');
  }

  // 8. Her token still "looks" valid for a while (tokens last up to an hour), but the login is gone.
  {
    const r = await callFunction({ token: mallory.token });
    const fine = await victorIsFine(victor, victorPhoto);
    check('8. her old token, after her account is gone', refused(r.status) && fine, `HTTP ${r.status}`);
  }
} catch (e) {
  check('setup / run', false, e.message);
} finally {
  // Clean up whatever's left, whatever happened above.
  for (const user of [mallory, victor]) {
    if (!user) continue;
    const { data } = await admin.storage.from(BUCKET).list(user.id);
    const paths = (data ?? []).filter((f) => f.id !== null).map((f) => `${user.id}/${f.name}`);
    if (paths.length) await admin.storage.from(BUCKET).remove(paths);
    if (await userExists(user.id)) await admin.auth.admin.deleteUser(user.id);
  }
  const leftovers = [];
  for (const user of [mallory, victor]) if (user && (await userExists(user.id))) leftovers.push(user.id);
  check('cleanup: throwaway logins deleted', leftovers.length === 0, `${leftovers.length} left behind`);
}

const allPass = results.every((r) => r.pass);
console.log(
  allPass
    ? '\nPASS  summary: nobody can delete someone else\'s account'
    : '\nFAIL  summary: read the FAIL lines above'
);
process.exit(allPass ? 0 : 1);
