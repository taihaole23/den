// =====================================================================
// den. — supabase/functions/_shared/expo.ts   (Push step B7, red-team fix #1)
//
// Talking to Expo's push service, for ONE ping at a time. Shared by send-pings (status
// and plan pings) and poke (one roommate pokes another). Supabase bundles `_shared` into every
// function that imports it when that function is deployed; `_shared` is never deployed
// on its own (the underscore tells the CLI it isn't a function).
//
// Also here: photoLink(), the sender's face on a ping (Ping faces + Poke, 0025).
//
// Why one ping per request (was: up to 100 messages from every suite in one request):
// Expo refuses a WHOLE request if its addresses belong to more than one Expo project
// (error PUSH_TOO_MANY_EXPERIENCE_IDS). save_push_token only checks an address's shape,
// so anyone can save an address from some other Expo app. Mixed into a shared request,
// that one address used to sink every suite's pings in that tick
// (docs/push-security-review.md, finding 1). Now a bad address can only spoil the ping
// it's in, and even that ping is rescued:
//
// If Expo says PUSH_TOO_MANY_EXPERIENCE_IDS, the ping is split up and sent again:
//   - by the groups Expo lists in the error's `details` ("a mapping of experience names
//     to their associated push tokens", Expo docs). The docs don't show its exact shape,
//     so anything we can't read falls back to one request per phone.
//   - groups that now go through: delivered as normal.
//   - groups Expo still refuses as a whole (it won't fix itself: a 4xx that isn't a 429)
//     WHILE at least one other group went through: those addresses belong to another
//     project. They're handed back as `refused`, and index.ts deletes them so they can't
//     keep failing.
//   - if NO group goes through, nothing is deleted. Then the problem is probably on our
//     side (say, the Expo access token was revoked), and deleting real phones would make
//     it worse.
//
// No Deno-only features in this file, so supabase/tests/send_pings_check.mjs can test
// it with a pretend Expo on any computer (Node).
// =====================================================================

export const EXPO_SEND_URL = 'https://exp.host/--/api/v2/push/send';
export const EXPO_BATCH = 100; // Expo: "an array of up to 100 message objects"
// A ping goes to at most 7 roommates × 10 phones = 70 addresses, so one request is enough
// today. Bigger suites would still be split into 100s.

export type ExpoMessage = {
  to: string;
  title: string;
  body: string;
  // Must be a channel the app creates (src/lib/push.ts), or the phone drops the message.
  channelId: 'status' | 'pokes' | 'pokes-quiet' | 'plans';
  // What a tap opens: userId = that person's page, planId = that plan.
  data: { type: 'status' | 'poke'; userId: string } | { type: 'plan'; planId: string; userId: string };
  priority: 'high' | 'normal';
  ttl: number;
  // A picture, shown by Android as the thumbnail on the right (bigger when expanded).
  // Expo: "A notification that carries its own image uses that image instead" (of the icon).
  richContent?: { image: string };
};

// ─── photoLink: the sender's face ──────────────────────────────────────────────
//
// Photos live in the PRIVATE `avatars` bucket, so a ping can't just point at one: it carries a
// signed link that works for 1 hour. The phone downloads the picture the moment the ping arrives
// (pings expire after 30 min), so an hour is enough.
// ⚠️ Privacy: the link travels through Expo and Google (FCM), and anyone holding it can open the
// photo until it expires. Only people who chose a photo have one; emoji / initial = no picture.
//
// Never throws, never blocks a ping: no photo, or any problem making the link → null, and the
// ping goes out as text only.
export const PHOTO_BUCKET = 'avatars';
export const PHOTO_LINK_SECONDS = 60 * 60;

// Just the part of the Supabase client this needs (so a test can pass a pretend one).
export type StorageClient = {
  storage: {
    from(bucket: string): {
      createSignedUrl(
        path: string,
        expiresIn: number,
      ): Promise<{ data: { signedUrl: string } | null; error: unknown }>;
    };
  };
};

export async function photoLink(admin: StorageClient, path: string | null): Promise<string | null> {
  if (!path) return null;
  try {
    const { data, error } = await admin.storage.from(PHOTO_BUCKET).createSignedUrl(path, PHOTO_LINK_SECONDS);
    if (error || !data?.signedUrl) {
      console.error('photo link failed'); // never the path: it contains the person's id
      return null;
    }
    return data.signedUrl;
  } catch {
    console.error('photo link failed');
    return null;
  }
}

export type Ticket =
  | { status: 'ok'; id: string }
  | { status: 'error'; message?: string; details?: { error?: string } };

// What one request to Expo came back with.
export type PostResult =
  | { kind: 'tickets'; tickets: Ticket[] } // accepted (each phone has its own ticket)
  | { kind: 'refused'; status: number; codes: string[]; details: unknown } // a 4xx that won't fix itself
  | { kind: 'unreachable' }; // network / 429 / 5xx, still failing after the retries

export type Post = (messages: ExpoMessage[]) => Promise<PostResult>;

// How one ping went.
export type PingOutcome = {
  requests: number; // requests made to Expo (1 normally; more after a split)
  accepted: number; // phones Expo took
  rejected: number; // phones with an error ticket
  lost: number; // phones whose message never got a ticket (request refused / Expo down)
  split: boolean; // PUSH_TOO_MANY_EXPERIENCE_IDS happened and the ping was split
  dead: string[]; // DeviceNotRegistered (app uninstalled): delete
  refused: string[]; // another project's addresses: delete
};

const MIXED_PROJECTS = 'PUSH_TOO_MANY_EXPERIENCE_IDS';

export async function sendPing(messages: ExpoMessage[], post: Post): Promise<PingOutcome> {
  const out: PingOutcome = { requests: 0, accepted: 0, rejected: 0, lost: 0, split: false, dead: [], refused: [] };

  for (let i = 0; i < messages.length; i += EXPO_BATCH) {
    const chunk = messages.slice(i, i + EXPO_BATCH);
    const res = await post(chunk);
    out.requests++;

    if (res.kind === 'tickets') {
      tally(out, chunk, res.tickets);
      continue;
    }

    if (res.kind === 'refused' && res.codes.includes(MIXED_PROJECTS) && chunk.length > 1) {
      out.split = true;
      const groups = splitByProject(chunk, res.details);
      const results: PostResult[] = [];
      for (const group of groups) {
        results.push(await post(group));
        out.requests++;
      }
      const anyWentThrough = results.some((r) => r.kind === 'tickets');
      results.forEach((r, g) => {
        const group = groups[g];
        if (r.kind === 'tickets') {
          tally(out, group, r.tickets);
        } else {
          out.lost += group.length;
          // Only blame the group if another one got through (see the top of the file).
          if (anyWentThrough && r.kind === 'refused') out.refused.push(...group.map((m) => m.to));
        }
      });
      continue;
    }

    // Refused for another reason, or Expo unreachable: this part of the ping is lost
    // (pings are sent at most once). Nobody's address is blamed.
    out.lost += chunk.length;
  }
  return out;
}

// Tickets come back "in the same order in which the messages were sent" (Expo docs).
function tally(out: PingOutcome, sent: ExpoMessage[], tickets: Ticket[]) {
  sent.forEach((m, j) => {
    const t = tickets[j];
    if (!t) {
      out.lost++;
    } else if (t.status === 'ok') {
      out.accepted++;
    } else {
      out.rejected++;
      if (t.details?.error === 'DeviceNotRegistered') out.dead.push(m.to);
    }
  });
}

// Groups the messages the way Expo's `details` does. Expected: { "@someone/app": [tokens] },
// but every part is checked, because the docs don't promise a shape. A message whose
// address isn't found in `details` gets a request of its own.
export function splitByProject(messages: ExpoMessage[], details: unknown): ExpoMessage[][] {
  const groupOf = new Map<string, number>(); // address → group number
  let groupCount = 0;

  if (details && typeof details === 'object' && !Array.isArray(details)) {
    for (const value of Object.values(details as Record<string, unknown>)) {
      const tokens = (Array.isArray(value) ? value : [value]).filter((t): t is string => typeof t === 'string');
      const ours = tokens.filter((t) => messages.some((m) => m.to === t) && !groupOf.has(t));
      if (ours.length === 0) continue;
      for (const t of ours) groupOf.set(t, groupCount);
      groupCount++;
    }
  }

  const groups: ExpoMessage[][] = Array.from({ length: groupCount }, () => []);
  for (const m of messages) {
    const g = groupOf.get(m.to);
    if (g === undefined) groups.push([m]); // not in details: on its own
    else groups[g].push(m);
  }
  return groups.filter((g) => g.length > 0);
}

// One real request to Expo. Retries twice on 429 (too many requests), a 5xx (Expo's side)
// or a network error, waiting 1 s, then 2 s (Expo: "use exponential backoff"). Any other
// 4xx isn't retried: it won't fix itself.
// Logs Expo's error CODES only (e.g. UNAUTHORIZED), never an address or a message.
export function makeExpoPost(
  accessToken: string | undefined,
  fetchFn: typeof fetch = fetch,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Post {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Accept-Encoding': 'gzip, deflate',
    'Content-Type': 'application/json',
  };
  // Enhanced Security for Push is on (B6): without this, Expo answers UNAUTHORIZED.
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  return async (messages) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) await sleep(1000 * 2 ** (attempt - 1));
      let res: Response;
      try {
        res = await fetchFn(EXPO_SEND_URL, { method: 'POST', headers, body: JSON.stringify(messages) });
      } catch {
        console.error('expo: network error');
        continue;
      }
      const body = (await res.json().catch(() => null)) as {
        data?: Ticket[];
        errors?: { code?: string; details?: unknown }[];
      } | null;

      if (res.ok && Array.isArray(body?.data) && !body?.errors?.length) {
        return { kind: 'tickets', tickets: body.data };
      }

      const codes = (body?.errors ?? []).map((e) => e.code ?? '').filter(Boolean);
      console.error('expo refused the request:', res.status, codes.join(','));
      if (res.status !== 429 && res.status < 500) {
        // A 200 with errors and no tickets counts as refused too (nothing was sent).
        const mixed = body?.errors?.find((e) => e.code === MIXED_PROJECTS);
        return { kind: 'refused', status: res.status, codes, details: mixed?.details };
      }
    }
    return { kind: 'unreachable' };
  };
}

// Runs `work` on every item, at most `limit` at a time.
export async function eachLimited<T>(items: T[], limit: number, work: (item: T) => Promise<void>) {
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++];
      await work(item);
    }
  });
  await Promise.all(runners);
}
