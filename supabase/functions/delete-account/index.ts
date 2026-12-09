// =====================================================================
// den. — supabase/functions/delete-account/index.ts   (Profile phase 2)
//
// "Delete my account." Runs on Supabase's servers (an Edge Function), never in the app.
//
// Why a server function? Deleting a login needs the project's SECRET key, and the secret
// key must never be inside the app (anyone can unpack an app and read what's in it).
// Supabase hands this function the secret key itself, as an environment variable
// (SUPABASE_SECRET_KEYS), on its own servers. It's not in our code, not in git, and not
// in .env.local. See docs/TECH-NOTES.md, "Deleting your account".
//
// What it does, in order:
//   1. Who's asking? Reads the caller's sign-in token (the "Authorization: Bearer ..."
//      header supabase.functions.invoke sends) and asks Supabase Auth whose it is.
//      No valid token → 401, nothing happens.
//   2. Deletes that person's photos from the private `avatars` bucket (their folder is
//      their user id). Done through the Storage API, because deleting Storage rows with
//      SQL would leave the files behind.
//   3. Deletes their login (auth.admin.deleteUser). Everything else follows by itself,
//      because every table points at the login with `on delete cascade`: profile,
//      status, location, suite membership (and the owner handover trigger, 0001), "you
//      were removed" notes. List items stay, shown as "Someone" (`on delete set null`).
//
// The important rule: it ONLY ever deletes the person whose token it was given. It never
// reads a user id from the request body, so there's nothing to point at someone else.
// (supabase/tests/delete_account_check.mjs tries anyway.)
//
// Deploy (from the project folder; the walkthrough is in docs/TECH-NOTES.md):
//   npx supabase functions deploy delete-account --use-api --remote=<project ref>
// =====================================================================

import { createClient } from 'npm:@supabase/supabase-js@2';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

const BUCKET = 'avatars';

// The browser version of den. (localhost while developing) calls this from another
// address, so browsers first ask "may I?" (a CORS "preflight", an OPTIONS request).
// '*' is fine here: the caller is identified by the token header, not by cookies.
function corsHeaders(req: Request): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    // Allow whichever headers supabase-js says it will send (authorization, apikey, ...).
    'Access-Control-Allow-Headers':
      req.headers.get('Access-Control-Request-Headers') ?? 'authorization, apikey, content-type, x-client-info',
    Vary: 'Access-Control-Request-Headers',
  };
}

function reply(req: Request, status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), 'Content-Type': 'application/json' },
  });
}

// The secret key, from Supabase's own default secrets (never typed in by us).
// New-style keys come as a JSON object of named keys; we use the one called "default".
// Older projects only have the legacy service_role key, so fall back to that.
function secretKey(): string | null {
  const keys = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (keys) {
    try {
      const parsed = JSON.parse(keys) as Record<string, string>;
      if (parsed.default) return parsed.default;
    } catch {
      // not JSON: fall through to the legacy key
    }
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? null;
}

// Every file in my avatars folder (there are at most 3: 0016's limit).
// list() only shows one folder level; files have an id, sub-folders don't.
async function deleteMyPhotos(admin: SupabaseClient, userId: string): Promise<boolean> {
  for (let round = 0; round < 5; round++) {
    const { data, error } = await admin.storage.from(BUCKET).list(userId, { limit: 100 });
    if (error) {
      console.error('list photos failed:', error.message);
      return false;
    }
    const paths = (data ?? []).filter((f) => f.id !== null).map((f) => `${userId}/${f.name}`);
    if (paths.length === 0) return true;
    const removed = await admin.storage.from(BUCKET).remove(paths);
    if (removed.error) {
      console.error('remove photos failed:', removed.error.message);
      return false;
    }
  }
  return false; // still finding files after 5 rounds: something's off, don't delete the login
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req) });
  if (req.method !== 'POST') return reply(req, 405, { error: 'use_post' });
  // A safety net: anything unexpected (some supabase-js calls throw instead of returning an
  // error) still gets a tidy answer the browser can read, and nothing half-done is reported as done.
  try {
    return await deleteCaller(req);
  } catch (e) {
    console.error('unexpected:', e instanceof Error ? e.message : e);
    return reply(req, 500, { error: 'unexpected' });
  }
});

async function deleteCaller(req: Request): Promise<Response> {

  const url = Deno.env.get('SUPABASE_URL');
  const key = secretKey();
  if (!url || !key) {
    console.error('missing SUPABASE_URL or secret key');
    return reply(req, 500, { error: 'server_setup' });
  }

  // 1. Who's asking? Only a real, signed-in user's token gets past this.
  const token = req.headers.get('Authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return reply(req, 401, { error: 'not_signed_in' });

  // The "admin" client: uses the secret key, so it can do things normal users can't.
  // That's exactly why it's only ever used on the id from the verified token below.
  const admin = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  // getUser(token) asks Supabase Auth to check the token (signature, expiry, and that the
  // login still exists). A publishable key, a made-up token or an expired one all fail here.
  const { data: who, error: whoError } = await admin.auth.getUser(token);
  if (whoError || !who.user) return reply(req, 401, { error: 'not_signed_in' });
  const userId = who.user.id;

  // 2. Photos first. If this fails, stop: better to keep the account than leave
  //    orphaned photos nobody can ever delete.
  if (!(await deleteMyPhotos(admin, userId))) return reply(req, 500, { error: 'photos_failed' });

  // 3. The login itself (a hard delete: the row is really gone, not just marked).
  const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
  if (deleteError) {
    console.error('deleteUser failed:', deleteError.message);
    return reply(req, 500, { error: 'delete_failed' });
  }

  return reply(req, 200, { deleted: true });
}
