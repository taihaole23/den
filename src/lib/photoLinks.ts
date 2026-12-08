// Turning a photo's path (profiles.avatar_path, like "<their id>/<name>.jpg") into something
// an <Image> can show.
//
// The `avatars` bucket is private (decision log: "Private bucket + short-lived links"), so a
// photo has no permanent web address. Instead the app asks Storage for a SIGNED link: a link
// with a secret in it that works for LINK_LIFETIME and then stops. Storage only makes one if
// the rules allow it (0016: it's mine, or a current suitemate's).
//
//   usePhotoUri(path) → a link to show, or null while there isn't one yet (or there's no photo)
//   primePhoto(path, uri) → "this path looks like this" (my new photo, before Storage has it)
//
// Caching:
//   - Links: kept in memory until shortly before they run out, so each photo is signed once
//     per app open, not once per avatar on screen. Paths asked for at the same moment (Home
//     opening with 6 roommates) go in ONE request.
//   - The pictures themselves: <Image> from expo-image saves them on the phone's disk under
//     the PATH (cacheKey), not the link. Links change every time; paths never do (a new
//     photo = a new path). So a photo downloads once, ever, per phone. (On the web the browser
//     caches by link instead, so it re-downloads after the link changes.)

import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { Image } from 'expo-image';

import { supabase } from './supabase';

export const AVATAR_BUCKET = 'avatars';

const LINK_LIFETIME_S = 60 * 60; // 1 hour
const RENEW_BEFORE_MS = 5 * 60 * 1000; // treat a link as gone 5 minutes early, so it never dies mid-download
const GATHER_MS = 30; // paths asked for within this long are signed together

type Link = { uri: string; goodUntil: number }; // goodUntil: ms since 1970 (Infinity = a local preview)

const links = new Map<string, Link>();
const waiting = new Map<string, ((uri: string | null) => void)[]>(); // paths being signed → who's waiting
let gathered: string[] = [];
let gatherTimer: ReturnType<typeof setTimeout> | null = null;

const fresh = (link: Link | undefined) => (link && link.goodUntil - RENEW_BEFORE_MS > Date.now() ? link.uri : null);

// "This path looks like this": my new photo shows from the phone's own copy straight away,
// with no download (and on a phone, expo-image saves it to the disk cache under the path).
export function primePhoto(path: string, uri: string) {
  links.set(path, { uri, goodUntil: Infinity });
}

// No link (offline, say)? On a phone, the picture may already be in expo-image's disk cache
// under its path: show that file. (Not on the web: browsers have no such look-up.)
// ⚠️ Not tried on a phone yet: needs the new development build.
async function savedOnPhone(path: string): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  try {
    const file = await Image.getCachePathAsync(path);
    if (!file) return null;
    return file.includes('://') ? file : `file://${file}`;
  } catch {
    return null;
  }
}

async function signGathered() {
  const paths = gathered;
  gathered = [];
  gatherTimer = null;
  const { data, error } = await supabase.storage.from(AVATAR_BUCKET).createSignedUrls(paths, LINK_LIFETIME_S);
  const goodUntil = Date.now() + LINK_LIFETIME_S * 1000;
  for (const path of paths) {
    // Each path gets its own answer: one roommate's photo can fail (say they just left) while the rest work.
    const answer = data?.find((d) => d.path === path);
    let uri = !error && answer && !answer.error ? answer.signedUrl : null;
    if (uri) links.set(path, { uri, goodUntil });
    else {
      if (__DEV__) console.warn('[den] no link for photo', path, error?.message ?? answer?.error);
      uri = await savedOnPhone(path); // offline? the copy on the phone still works
    }
    for (const done of waiting.get(path) ?? []) done(uri);
    waiting.delete(path);
  }
}

// A link for this path: from memory if there's a good one, otherwise signed (with any others asked for now).
function linkFor(path: string): Promise<string | null> {
  return new Promise((resolve) => {
    const known = fresh(links.get(path));
    if (known) return resolve(known);
    const already = waiting.get(path);
    if (already) return already.push(resolve);
    waiting.set(path, [resolve]);
    gathered.push(path);
    gatherTimer ??= setTimeout(signGathered, GATHER_MS);
  });
}

// What to show for this path: { path, uri } once there's a link. Null path → null.
// Tagged with its path, so a new photo never shows the old photo's link for a moment.
export function usePhotoUri(path: string | null | undefined): string | null {
  const [found, setFound] = useState<{ path: string; uri: string | null } | null>(null);
  const known = path ? fresh(links.get(path)) : null;

  useEffect(() => {
    if (!path || known) return;
    let current = true;
    linkFor(path).then((uri) => {
      if (current) setFound({ path, uri });
    });
    return () => {
      current = false;
    };
  }, [path, known]);

  if (!path) return null;
  return known ?? (found?.path === path ? found.uri : null);
}

// Signed out: forget every link (they were made for the last person's rules).
export function forgetPhotoLinks() {
  links.clear();
}
