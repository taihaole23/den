// Profile photos: taking or choosing one, cleaning it, and putting it in Supabase Storage.
//
//   pickPhoto('camera' | 'library') → the phone's camera or photo picker (square crop on Android)
//   preparePhoto(uri)                → a clean 512 × 512 JPEG, ready to upload
//   newPhotoPath(userId)             → avatars/<my id>/<new random name>.jpg (a new name every time)
//   uploadMyPhoto(path, photo)       → puts it there
//   tidyMyPhotos(userId, keep)       → my folder is full? delete everything but my current photo
//   deletePhotoFile(path)            → removes one of my files (an old photo, or an upload that didn't get used)
//
// Showing photos (signed links, caching) is src/lib/photoLinks.ts.
// The rules Storage enforces (my folder only, 1 MB, JPEG, max 3 files, only my suite can see
// them) are in supabase/migrations/0016_avatar_photos.sql: this file can't get round them.
//
// Location data: phone photos can say where they were taken (EXIF / GPS). preparePhoto()
// re-draws the picture into a brand-new, smaller JPEG, cuts out any private block Android's encoder
// added back (stripPhotoMetadata: it does that for "Ultra HDR" photos). Then it
// CHECKS the new file with findPhotoMetadata() and refuses to go on if anything is left.

import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as Crypto from 'expo-crypto';

import { describePhotoMetadata, findPhotoMetadata, stripPhotoMetadata } from './jpegMetadata';
import { AVATAR_BUCKET } from './photoLinks';
import { supabase } from './supabase';
const SIDE = 512; // pixels: sharp on the biggest avatar (120 points × 3 on a high-res phone ≈ 360)
const QUALITY = 0.8; // JPEG quality: about 40–90 KB per photo
const MAX_BYTES = 1024 * 1024; // the bucket's own limit (0016): 1 MB
const LOAD_AT_MOST = 2048; // big camera photos are shrunk while loading, so they don't fill the memory

export type PhotoProblem =
  | 'denied' // no permission for the camera
  | 'unreadable' // the picked file couldn't be opened as a picture
  | 'notClean' // location or other data survived (should never happen: see the top)
  | 'tooBig' // over 1 MB (should never happen at 512 × 512)
  | 'full' // Storage refused: already 3 files in my folder
  | 'offline'
  | 'signedOut'
  | 'unknown';

// A ready-to-upload photo: the bytes, plus a way to show it before it's uploaded.
export type PreparedPhoto = { bytes: Uint8Array; previewUri: string };

// ─── 1. Taking or choosing a photo ───

export async function pickPhoto(
  from: 'camera' | 'library'
): Promise<{ ok: true; uri: string } | { ok: false; reason: 'cancelled' | 'denied' | 'unknown' }> {
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: 'images',
    allowsEditing: true, // Android: the crop screen, ...
    aspect: [1, 1], // ... locked to a square
    quality: 1, // we shrink it ourselves (preparePhoto), once
    exif: false, // don't even hand us the EXIF data
  };
  try {
    if (from === 'camera') {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) return { ok: false, reason: 'denied' };
    }
    // The photo library needs no permission: Android's own photo picker only hands over the one photo you pick.
    const result = from === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled || !result.assets[0]) return { ok: false, reason: 'cancelled' };
    return { ok: true, uri: result.assets[0].uri };
  } catch (error) {
    if (__DEV__) console.warn('[den] pickPhoto failed:', error);
    return { ok: false, reason: 'unknown' };
  }
}

// ─── 2. Making it a clean, small square ───

// base64 text → bytes (atob is built into browsers and React Native's JavaScript engine).
function bytesFromBase64(base64: string) {
  const text = atob(base64);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

export async function preparePhoto(uri: string): Promise<{ ok: true; photo: PreparedPhoto } | { ok: false; reason: PhotoProblem }> {
  let base64: string | undefined;
  try {
    // Load it (shrunk if it's huge), then cut the biggest square out of the middle.
    // (Android's crop screen already made it square; the web and iOS's picker may not have.)
    const loaded = await ImageManipulator.manipulate(uri, { maxWidth: LOAD_AT_MOST, maxHeight: LOAD_AT_MOST }).renderAsync();
    const side = Math.min(loaded.width, loaded.height);
    const square = await ImageManipulator.manipulate(loaded)
      .crop({ originX: Math.floor((loaded.width - side) / 2), originY: Math.floor((loaded.height - side) / 2), width: side, height: side })
      .resize({ width: SIDE, height: SIDE })
      .renderAsync();
    // Save as a brand-new JPEG. Only the pixels go in: no EXIF, no GPS.
    base64 = (await square.saveAsync({ format: SaveFormat.JPEG, compress: QUALITY, base64: true })).base64;
  } catch (error) {
    if (__DEV__) console.warn('[den] preparePhoto failed:', error);
    return { ok: false, reason: 'unreadable' };
  }
  if (!base64) return { ok: false, reason: 'unreadable' };

  const saved = bytesFromBase64(base64);
  // Android's encoder can write EXIF / XMP back into an "Ultra HDR" photo (e.g. Samsung selfies),
  // so cut every private block out (src/lib/jpegMetadata.ts) ...
  const bytes = stripPhotoMetadata(saved);
  if (!bytes) return { ok: false, reason: 'unreadable' };
  if (__DEV__ && bytes.length !== saved.length) {
    console.log('[den] removed from photo:', describePhotoMetadata(saved).join(' | ') || 'trailing data only');
  }
  // ... then CHECK the result: anything private still in the file → don't upload it.
  const leftover = findPhotoMetadata(bytes);
  if (leftover.length) {
    if (__DEV__) console.warn('[den] photo still has:', leftover.join(', '));
    return { ok: false, reason: 'notClean' };
  }
  if (bytes.length > MAX_BYTES) return { ok: false, reason: 'tooBig' };
  return { ok: true, photo: { bytes, previewUri: `data:image/jpeg;base64,${base64}` } };
}

// ─── 3. Uploading it, and tidying up ───

// What a Storage error means for us. No status = the request never got an answer.
function problemFrom(error: { status?: number; statusCode?: string; message: string }, what: string): PhotoProblem {
  if (error.status === undefined) return 'offline';
  if (__DEV__) console.warn(`[den] ${what} failed:`, error.status, error.statusCode, error.message);
  // Storage says 403 / "row-level security" when a rule says no. For a normal upload into my own
  // folder, the only rule that can say no is "fewer than 3 files" (0016).
  if (error.status === 403 || /row-level security/i.test(error.message)) return 'full';
  return 'unknown';
}

// Every photo gets a new random name (decision log: "A new file name for every photo"),
// so a phone that cached the old photo never shows it in place of the new one.
export const newPhotoPath = (userId: string) => `${userId}/${Crypto.randomUUID()}.jpg`;

// Upload to `path` (from newPhotoPath). The path is made first so the app can show the
// photo (primePhoto in photoLinks.ts) while it uploads.
export async function uploadMyPhoto(path: string, photo: PreparedPhoto): Promise<{ ok: true } | { ok: false; reason: PhotoProblem }> {
  const { error } = await supabase.storage.from(AVATAR_BUCKET).upload(path, photo.bytes.buffer as ArrayBuffer, {
    contentType: 'image/jpeg',
    upsert: false, // never overwrite (there's no rule that would allow it anyway)
  });
  if (error) return { ok: false, reason: problemFrom(error, 'uploadMyPhoto') };
  return { ok: true };
}

// Deletes one of my files. Best effort: if it fails, the file just sits there (the 3-file
// limit has one spare for exactly this), and tidyMyPhotos() clears it next time.
export async function deletePhotoFile(path: string) {
  const { error } = await supabase.storage.from(AVATAR_BUCKET).remove([path]);
  if (error && __DEV__) console.warn('[den] deletePhotoFile failed:', error.message);
  return !error;
}

// My folder is full (3 files)? Delete every file in it except `keep` (my current photo).
// Only called when an upload was refused for being full, while no other photo is uploading.
export async function tidyMyPhotos(userId: string, keep: string | null) {
  const { data, error } = await supabase.storage.from(AVATAR_BUCKET).list(userId);
  if (error) return false;
  const extra = data.map((file) => `${userId}/${file.name}`).filter((path) => path !== keep);
  if (!extra.length) return false;
  const removed = await supabase.storage.from(AVATAR_BUCKET).remove(extra);
  return !removed.error;
}
