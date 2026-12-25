// =====================================================================
// den. — supabase/functions/google-calendar/seal.ts
//
// Locks Google's long-lasting permission before it's saved, and unlocks it again (AES-256-GCM,
// built into Deno, browsers and Node). The key is the Supabase secret GOOGLE_CALENDAR_KEY: it's
// never in the database, so a copy of the database can't open anything.
//
// The owner's id is mixed in ("additional data"): a locked permission only opens for the person
// it was locked for, even if a row were ever copied to someone else.
//
// What gets saved: "v1." + base64(12 random bytes + the locked text). Changed or damaged in any
// way → it doesn't open (null). Replacing the key = everyone on the website connects again.
// =====================================================================

const IV_BYTES = 12; // the size AES-GCM is made for; new random ones every time

// The key from its base64 text, or null unless it's exactly 32 bytes.
export async function readKey(text: string | undefined): Promise<CryptoKey | null> {
  const bytes = fromBase64((text ?? '').trim());
  if (bytes?.length !== 32) return null;
  return await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function seal(key: CryptoKey, owner: string, text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const locked = new Uint8Array(await crypto.subtle.encrypt(lockFor(owner, iv), key, new TextEncoder().encode(text)));
  return `v1.${btoa(String.fromCharCode(...iv, ...locked))}`;
}

export async function unseal(key: CryptoKey, owner: string, sealed: string): Promise<string | null> {
  const bytes = sealed.startsWith('v1.') ? fromBase64(sealed.slice(3)) : null;
  if (!bytes || bytes.length <= IV_BYTES) return null;
  try {
    const open = await crypto.subtle.decrypt(lockFor(owner, bytes.slice(0, IV_BYTES)), key, bytes.slice(IV_BYTES));
    return new TextDecoder().decode(open);
  } catch {
    return null; // wrong key, wrong person, or damaged
  }
}

const lockFor = (owner: string, iv: Uint8Array<ArrayBuffer>) => ({
  name: 'AES-GCM',
  iv,
  additionalData: new TextEncoder().encode(owner),
});

function fromBase64(text: string): Uint8Array<ArrayBuffer> | null {
  try {
    return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}
