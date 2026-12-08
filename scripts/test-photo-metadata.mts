// Tests for the "no hidden location in profile photos" check (src/lib/jpegMetadata.ts).
//
// Run it:            node scripts/test-photo-metadata.mts
//   → every line should say PASS.
//
// Check a real photo: node scripts/test-photo-metadata.mts path/to/photo.jpg
//   → says whether that file has EXIF / GPS / other private blocks. Use it on a photo
//     downloaded from Supabase (Storage → avatars → your folder → Download) to prove the
//     uploaded copy is clean, and on a phone photo to see what it had before.
//
// (Node 22.18+ runs TypeScript files directly, which is why this ends in .mts.)

import { readFileSync } from 'node:fs';

import { findPhotoMetadata } from '../src/lib/jpegMetadata.ts';

// ─── Checking one real file ───
const file = process.argv[2];
if (file) {
  const found = findPhotoMetadata(new Uint8Array(readFileSync(file)));
  console.log(found.length ? `NOT CLEAN: ${file} has ${found.join(', ')}` : `CLEAN: ${file} has no EXIF, GPS, XMP, IPTC or comments`);
  process.exit(found.length ? 1 : 0);
}

// ─── Building small test JPEGs by hand ───
const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));
// A block: marker type + 2-byte length (counting itself) + body.
const block = (type: number, body: Uint8Array) => {
  const length = body.length + 2;
  return [0xff, type, length >> 8, length & 0xff, ...body];
};

const SOI = [0xff, 0xd8];
const JFIF = block(0xe0, bytes('JFIF\0', [1, 1, 0, 0, 1, 0, 1, 0, 0]));
const ICC = block(0xe2, bytes('ICC_PROFILE\0', [1, 1, 0, 0]));
const TABLE = block(0xdb, new Uint8Array(65)); // a quantisation table
const PICTURE = [0xff, 0xda, 0, 8, 1, 1, 0, 0, 0x3f, 0, 0x12, 0x34, 0x56, 0xff, 0x00, 0x78, 0xff, 0xd9];

// A real-shaped EXIF block with a GPS position in it (TIFF, little-endian):
// IFD0 has one entry, GPSInfo (tag 0x8825), pointing at a GPS IFD with GPSLatitudeRef = 'N'.
const tiff = bytes(
  'II', [0x2a, 0], [8, 0, 0, 0], // header, IFD0 at offset 8
  [1, 0], [0x25, 0x88, 4, 0, 1, 0, 0, 0, 26, 0, 0, 0], [0, 0, 0, 0], // IFD0: GPSInfo → offset 26
  [1, 0], [1, 0, 2, 0, 2, 0, 0, 0], 'N\0\0\0', [0, 0, 0, 0] // GPS IFD: GPSLatitudeRef "N"
);
const EXIF_WITH_GPS = block(0xe1, new Uint8Array([...bytes('Exif\0\0'), ...tiff]));
const XMP = block(0xe1, bytes('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>'));
const IPTC = block(0xed, bytes('Photoshop 3.0\0'));
const COMMENT = block(0xfe, bytes('taken in room 412'));

const jpeg = (...blocks: number[][]) => new Uint8Array([...SOI, ...blocks.flat(), ...PICTURE]);

// ─── The tests ───
let failures = 0;
const check = (name: string, got: string[], want: string[]) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  (got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)})`}`);
};

check('a clean photo (JFIF + tables) is clean', findPhotoMetadata(jpeg(JFIF, TABLE)), []);
check('a colour profile is allowed', findPhotoMetadata(jpeg(JFIF, ICC, TABLE)), []);
check('EXIF with a GPS position is found', findPhotoMetadata(jpeg(EXIF_WITH_GPS, TABLE)), ['EXIF']);
check('EXIF after the JFIF header is found', findPhotoMetadata(jpeg(JFIF, EXIF_WITH_GPS, TABLE)), ['EXIF']);
check('XMP is found', findPhotoMetadata(jpeg(JFIF, XMP)), ['XMP']);
check('IPTC (Photoshop) is found', findPhotoMetadata(jpeg(JFIF, IPTC)), ['IPTC']);
check('a text comment is found', findPhotoMetadata(jpeg(JFIF, COMMENT)), ['comment']);
check('everything at once is all found', findPhotoMetadata(jpeg(EXIF_WITH_GPS, XMP, IPTC, COMMENT)), ['EXIF', 'XMP', 'IPTC', 'comment']);
check('padding bytes between blocks are skipped', findPhotoMetadata(new Uint8Array([...SOI, 0xff, 0xff, ...EXIF_WITH_GPS, ...PICTURE])), ['EXIF']);
check('"EXIF" bytes inside the picture data are not a block', findPhotoMetadata(new Uint8Array([...SOI, ...JFIF, ...PICTURE.slice(0, 13), ...bytes('Exif'), ...PICTURE.slice(13)])), []);
check('a PNG is not a JPEG', findPhotoMetadata(bytes([0x89], 'PNG')), ['not a JPEG']);
check('an empty file is not a JPEG', findPhotoMetadata(new Uint8Array()), ['not a JPEG']);
check('a cut-off file is not trusted', findPhotoMetadata(new Uint8Array([...SOI, ...JFIF.slice(0, 6)])), ['not a JPEG']);
check('a cut-off file with EXIF still reports it', findPhotoMetadata(new Uint8Array([...SOI, ...EXIF_WITH_GPS])), ['EXIF', 'not a JPEG']);

console.log(failures ? `\n${failures} FAILED` : '\nALL PASS');
process.exit(failures ? 1 : 0);
