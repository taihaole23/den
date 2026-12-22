// =====================================================================
// den. — supabase/functions/calendar-link/safeOpen.ts
//
// Opens an address a person typed, without being tricked into opening something private.
// (Our server can reach places a stranger can't, so "open this for me" needs care.)
//   - https only, normal port, no password inside the link. webcal:// means https://.
//   - The site's address must be a public one. Checked before EVERY opening, so also after
//     each redirect (3 at most, followed by hand).
//   - 10 seconds for everything together, 5 MB at most (counted, not taken from the site's word).
//
// Every refusal answers "retry", the same as a site that's down. Otherwise the answer would
// tell a snoop which private addresses exist.
//
// The gap that stays: a hostile site could change its address between our check and the
// opening. Deno's fetch can't be told "use exactly this address". It would still only ever
// get calendar events back, never a page.
//
// A link is treated like a password: nothing in here logs one, or puts one in an error.
// No Deno-only features in this file (the tests run it in Node).
// =====================================================================

const MAX_LINK = 2000; // the database's limit too (0028)
const MAX_REDIRECTS = 3;
const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 10_000;

export type OpenDeps = {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  lookup: (host: string) => Promise<string[]>; // a site's name → its addresses
  timeoutMs?: number; // tests use a short one
};
export type Opened = { ok: true; text: string } | { ok: false; reason: 'gone' | 'retry' };

// What was typed → the link we'd open, or null when it isn't one we accept.
export function normalizeLink(text: string): string | null {
  const typed = text.trim().replace(/^webcals?:\/\//i, 'https://');
  if (!/^https:\/\//i.test(typed)) return null;
  let url: URL;
  try {
    url = new URL(typed);
  } catch {
    return null;
  }
  // `port` is '' for the normal one (443).
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  if (!url.hostname.includes('.') && !url.hostname.startsWith('[')) return null;
  url.hash = '';
  return url.href.length <= MAX_LINK ? url.href : null;
}

// ---------------------------------------------------------------------
// Public or private address?
// ---------------------------------------------------------------------
function parseV4(ip: string): number[] | null {
  const parts = ip.split('.');
  if (parts.length !== 4 || !parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255)) return null;
  return parts.map(Number);
}

// An IPv6 address → its 8 numbers.
function parseV6(ip: string): number[] | null {
  const halves = ip.split('::');
  if (halves.length > 2) return null;
  const groups = halves.map((half) => (half === '' ? [] : half.split(':')));
  const count = groups.reduce((n, g) => n + g.length, 0);
  if (halves.length === 1 ? count !== 8 : count > 7) return null;
  if (!groups.flat().every((g) => /^[0-9a-f]{1,4}$/i.test(g))) return null;
  const zeros = new Array(8 - count).fill('0');
  return [...groups[0], ...zeros, ...(groups[1] ?? [])].map((g) => parseInt(g, 16));
}

export function isPublicAddress(ip: string): boolean {
  const v4 = parseV4(ip);
  if (v4) {
    const [a, b, c] = v4;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false; // this machine, private, multicast, reserved
    if (a === 100 && b >= 64 && b <= 127) return false; // shared by internet providers
    if (a === 169 && b === 254) return false; // cloud servers keep their secrets here
    if (a === 172 && b >= 16 && b <= 31) return false; // private
    if (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99))) return false;
    if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return false; // test networks
    if (a === 203 && b === 0 && c === 113) return false;
    return true;
  }
  const v6 = parseV6(ip);
  if (!v6) return false;
  // Only 2000–3fff is the public internet. That already leaves out ::1, fc00::, fe80::, and an
  // old-style address dressed up as a new one (::ffff:10.0.0.1).
  if (v6[0] < 0x2000 || v6[0] > 0x3fff) return false;
  if (v6[0] === 0x2002) return false; // can hide a private old-style address
  if (v6[0] === 0x2001 && (v6[1] < 0x0200 || v6[1] === 0x0db8)) return false; // tunnels, examples
  if (v6[0] === 0x3fff && v6[1] < 0x1000) return false; // examples
  return true;
}

// ---------------------------------------------------------------------
// Opening
// ---------------------------------------------------------------------
const GONE = [400, 401, 403, 404, 410]; // private, or not there any more (Apple says 400 to a bad link)
const retry: Opened = { ok: false, reason: 'retry' };

export async function openLink(link: string, deps: OpenDeps): Promise<Opened> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeUp = new Promise<Opened>((resolve) => {
    timer = setTimeout(() => {
      stop.abort();
      resolve(retry);
    }, deps.timeoutMs ?? TIMEOUT_MS);
  });
  try {
    return await Promise.race([follow(link, deps, stop.signal), timeUp]);
  } finally {
    clearTimeout(timer);
  }
}

async function follow(link: string, deps: OpenDeps, signal: AbortSignal): Promise<Opened> {
  try {
    let next = link;
    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
      const url = normalizeLink(next);
      if (!url || !(await isSafeHost(new URL(url).hostname, deps.lookup)) || signal.aborted) return retry;

      const res = await deps.fetch(url, {
        redirect: 'manual', // so each new address gets checked too
        signal,
        headers: { Accept: 'text/calendar, */*;q=0.5', 'User-Agent': 'den-calendar/1.0' },
      });
      if (res.status >= 200 && res.status < 300) return await readText(res, signal);

      res.body?.cancel().catch(() => {});
      const location = res.headers.get('Location');
      if (res.status >= 300 && res.status < 400 && location) {
        const to = new URL(location, url);
        // Outlook doesn't say 404: it sends you to an error page that knows it was one.
        if (/\/errorfe\.aspx$/i.test(to.pathname) && GONE.includes(Number(to.searchParams.get('httpCode')))) {
          return { ok: false, reason: 'gone' };
        }
        next = to.href;
        continue;
      }
      return GONE.includes(res.status) ? { ok: false, reason: 'gone' } : retry;
    }
    return retry; // one redirect too many
  } catch {
    return retry; // down, cut off, or no such site
  }
}

async function isSafeHost(host: string, lookup: OpenDeps['lookup']): Promise<boolean> {
  if (host.startsWith('[')) return isPublicAddress(host.slice(1, -1)); // https://[2607:…]/
  if (parseV4(host)) return isPublicAddress(host); // https://142.…/ (new URL() already undid tricks like 0x7f.1)
  const addresses = await lookup(host);
  return addresses.length > 0 && addresses.every(isPublicAddress);
}

async function readText(res: Response, signal: AbortSignal): Promise<Opened> {
  if (!res.body) return { ok: true, text: '' };
  const reader = res.body.getReader();
  const giveUp = () => void reader.cancel().catch(() => {});
  signal.addEventListener('abort', giveUp, { once: true });
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  while (true) {
    const { done, value } = await reader.read();
    if (signal.aborted) return retry;
    if (done) break;
    bytes += value.byteLength;
    if (bytes > MAX_BYTES) {
      giveUp();
      return retry;
    }
    text += decoder.decode(value, { stream: true });
  }
  return { ok: true, text: text + decoder.decode() };
}
