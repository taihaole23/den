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
