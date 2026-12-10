// Does a JPEG still carry hidden extra information, like where the photo was taken?
//
// A JPEG file is a list of blocks ("segments"), each starting with a 2-byte marker
// (0xFF + a type byte) and its length. The picture itself comes after the "start of scan"
// block (0xFFDA). Everything before that is information about the picture, and some of
// it is private:
//   APP1  "Exif"  → camera, time taken, and GPS location (the one we really care about)
//   APP1  XMP     → the same kind of thing, written by editing apps
//   APP13         → Photoshop / IPTC: captions, names, places
//   COM           → a free-text comment
// Harmless blocks (JFIF header, colour profile, tables) are ignored.
//
// den. re-draws every profile photo at 512 × 512 before uploading it, which drops all of
// this. findPhotoMetadata() is the check that it really did: the app refuses to upload a
// photo where it finds anything (src/lib/avatarPhoto.ts), and
// scripts/test-photo-metadata.mts tests it.
//
// No imports on purpose: Node can run this file directly for the test.

// What each private block is called, by its marker's type byte.
const PRIVATE_BLOCKS: Record<number, string> = {
  0xe1: 'EXIF/XMP', // APP1 (told apart below)
  0xed: 'IPTC', // APP13
  0xfe: 'comment', // COM
};

const START_OF_IMAGE = 0xd8;
const START_OF_SCAN = 0xda;

// Is this byte the type of a marker with no length after it (RST0–7, SOI, EOI, TEM)?
const standsAlone = (type: number) => (type >= 0xd0 && type <= 0xd9) || type === 0x01;

const startsWith = (bytes: Uint8Array, at: number, text: string) => {
  for (let i = 0; i < text.length; i++) if (bytes[at + i] !== text.charCodeAt(i)) return false;
  return true;
};

// Returns the private blocks found, e.g. ['EXIF'], or [] for a clean photo.
// Something that isn't a readable JPEG returns ['not a JPEG'], so it can never pass as clean.
export function findPhotoMetadata(bytes: Uint8Array): string[] {
  if (bytes[0] !== 0xff || bytes[1] !== START_OF_IMAGE) return ['not a JPEG'];
  const found: string[] = [];
  let at = 2;
  while (at < bytes.length) {
    if (bytes[at] !== 0xff) return [...found, 'not a JPEG']; // lost our place: don't trust it
    const type = bytes[at + 1];
    if (type === 0xff) {
      at += 1; // padding between blocks
      continue;
    }
    if (type === START_OF_SCAN) return found; // the picture starts: no more information blocks
    if (standsAlone(type)) {
      at += 2;
      continue;
    }
    if (at + 3 >= bytes.length) return [...found, 'not a JPEG'];
    const length = (bytes[at + 2] << 8) | bytes[at + 3]; // includes its own 2 bytes
    if (length < 2) return [...found, 'not a JPEG'];
    const name = PRIVATE_BLOCKS[type];
    if (name) {
      const body = at + 4;
      if (type === 0xe1) found.push(startsWith(bytes, body, 'Exif') ? 'EXIF' : startsWith(bytes, body, 'http://ns.adobe.com/xap') ? 'XMP' : 'APP1');
      else found.push(name);
    }
    at += 2 + length;
  }
  return [...found, 'not a JPEG']; // ran out of file before the picture started
}

// ─── Removing it ───
//
// Why this exists: on newer Android phones (e.g. Samsung selfies), photos are "Ultra HDR": a normal
// picture plus a hidden brightness layer (a "gain map"). When den. re-saves such a photo, Android's
// own JPEG encoder writes the gain map back, with an XMP block describing it, an EXIF block, and a
// second small picture glued on after the first one ends. So re-drawing alone isn't enough there.
//
// stripPhotoMetadata() rebuilds the file keeping ONLY what's needed to draw the picture:
//   kept:    the JFIF header (APP0), the colour profile (APP2 "ICC_PROFILE"), the tables, the
//            pixel data, and the end marker
//   dropped: every other APPn block (EXIF, XMP, IPTC, the gain map's index), comments, and
//            anything after the picture's end marker (the gain map picture)
// The result is a plain picture without the HDR layer. findPhotoMetadata() still checks it after.
// Returns null if the file can't be read as a JPEG.

const APP0 = 0xe0;
const APP2 = 0xe2;
const APP15 = 0xef;
const COMMENT = 0xfe;
const END_OF_IMAGE = 0xd9;

export function stripPhotoMetadata(bytes: Uint8Array): Uint8Array | null {
  if (bytes[0] !== 0xff || bytes[1] !== START_OF_IMAGE) return null;
  const keep: [number, number][] = [[0, 2]]; // [start, end) byte ranges to copy; starts with the SOI marker
  let at = 2;
  while (at + 1 < bytes.length) {
    if (bytes[at] !== 0xff) return null; // lost our place: don't guess
    const type = bytes[at + 1];
    if (type === 0xff) {
      at += 1; // padding
      continue;
    }
    if (type === END_OF_IMAGE) {
      keep.push([at, at + 2]);
      return join(bytes, keep); // stop here: whatever follows (the gain map picture) is left out
    }
    if (standsAlone(type)) {
      keep.push([at, at + 2]);
      at += 2;
      continue;
    }
    if (at + 3 >= bytes.length) return null;
    const length = (bytes[at + 2] << 8) | bytes[at + 3];
    if (length < 2 || at + 2 + length > bytes.length) return null;
    const end = at + 2 + length;
    const isApp = type >= APP0 && type <= APP15;
    const allowed =
      !isApp ? type !== COMMENT : type === APP0 || (type === APP2 && startsWith(bytes, at + 4, 'ICC_PROFILE'));
    if (allowed) keep.push([at, end]);
    at = end;

    if (type === START_OF_SCAN) {
      // The pixel data follows, with no length of its own. It ends at the next real marker:
      // inside it, 0xFF is always followed by 0x00 (an escaped byte) or a restart marker.
      let scan = at;
      while (scan + 1 < bytes.length) {
        if (bytes[scan] === 0xff) {
          const next = bytes[scan + 1];
          if (next !== 0x00 && !(next >= 0xd0 && next <= 0xd7)) break;
          scan += 2;
        } else {
          scan += 1;
        }
      }
      keep.push([at, scan]);
      at = scan;
    }
  }
  return null; // no end marker: a cut-off file
}

function join(bytes: Uint8Array, ranges: [number, number][]) {
  const out = new Uint8Array(ranges.reduce((sum, [a, b]) => sum + (b - a), 0));
  let o = 0;
  for (const [a, b] of ranges) {
    out.set(bytes.subarray(a, b), o);
    o += b - a;
  }
  return out;
}

// For development logs only: what's in the private blocks, briefly (e.g. "EXIF: 3 tags, GPS: no").
// Reads the EXIF block's first directory (IFD0); tag 0x8825 there means "has a GPS section".
export function describePhotoMetadata(bytes: Uint8Array): string[] {
  const notes: string[] = [];
  let at = 2;
  while (at + 3 < bytes.length && bytes[at] === 0xff && bytes[at + 1] !== START_OF_SCAN) {
    const type = bytes[at + 1];
    const length = (bytes[at + 2] << 8) | bytes[at + 3];
    const body = at + 4;
    if (type === 0xe1 && startsWith(bytes, body, 'Exif')) {
      const tiff = body + 6;
      const little = bytes[tiff] === 0x49; // "II" = little-endian, "MM" = big-endian
      const u16 = (i: number) => (little ? bytes[i] | (bytes[i + 1] << 8) : (bytes[i] << 8) | bytes[i + 1]);
      const u32 = (i: number) => (little ? u16(i) + u16(i + 2) * 65536 : u16(i) * 65536 + u16(i + 2));
      const ifd0 = tiff + u32(tiff + 4);
      const count = ifd0 + 2 <= at + 2 + length ? u16(ifd0) : 0;
      const tags: string[] = [];
      for (let i = 0; i < count && ifd0 + 2 + i * 12 + 2 <= at + 2 + length; i++) {
        tags.push('0x' + u16(ifd0 + 2 + i * 12).toString(16).padStart(4, '0'));
      }
      notes.push(`EXIF: tags ${tags.join(' ') || 'none'}, GPS: ${tags.includes('0x8825') ? 'YES' : 'no'}`);
    } else if (type === 0xe1) {
      const text = String.fromCharCode(...bytes.subarray(body, Math.min(at + 2 + length, body + 160)));
      notes.push(`XMP/APP1: ${text.replace(/[^\x20-\x7e]/g, '.')}`);
    }
    if (length < 2) break;
    at += 2 + length;
  }
  return notes;
}
