// Tests for src/lib/encryptedStorage.ts: the saved login must never sit on the phone as
// readable text, and a problem with the key must never crash den. or leak the login.
//
// Run it:  node scripts/test-encrypted-storage.mts
//   → every line should say PASS.
//
// The encryption here is real AES-GCM (Node's own). Only the phone's two storage places are
// stand-ins: a Map for AsyncStorage and a variable for the Android Keystore.

import { webcrypto } from 'node:crypto';

import { makeEncryptedStorage } from '../src/lib/encryptedStorage.ts';

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = actual === expected;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${ok ? '' : ` (got ${JSON.stringify(actual)}, wanted ${JSON.stringify(expected)})`}`);
}

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');
const importKey = (key: string) =>
  webcrypto.subtle.importKey('raw', Buffer.from(key, 'base64'), 'AES-GCM', false, ['encrypt', 'decrypt']);

const cipher = {
  newKey: async () => b64(webcrypto.getRandomValues(new Uint8Array(32))),
  encrypt: async (text: string, key: string) => {
    const iv = webcrypto.getRandomValues(new Uint8Array(12));
    const sealed = await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, await importKey(key), Buffer.from(text));
    return b64(Buffer.concat([iv, new Uint8Array(sealed)]));
  },
  decrypt: async (sealed: string, key: string) => {
    const all = Buffer.from(sealed, 'base64');
    const plain = await webcrypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12) }, await importKey(key), all.subarray(12));
    return Buffer.from(plain).toString();
  },
};

// One pretend phone. `open()` is den. starting: same storage, nothing remembered in memory.
function phone() {
  const disk = new Map<string, string>();
  const vault = { key: null as string | null, broken: false, writes: 0 };
  const open = () =>
    makeEncryptedStorage({
      store: {
        getItem: async (k) => disk.get(k) ?? null,
        setItem: async (k, v) => void disk.set(k, v),
        removeItem: async (k) => void disk.delete(k),
      },
      keyVault: {
        read: async () => {
          if (vault.broken) throw new Error('keystore unavailable');
          return vault.key;
        },
        write: async (key) => {
          if (vault.broken) throw new Error('keystore unavailable');
          vault.writes++;
          vault.key = key;
        },
      },
      cipher,
    });
  return { disk, vault, open };
}

const SESSION = JSON.stringify({ refresh_token: 'very-secret', name: 'Zoë 🏠', filler: 'x'.repeat(4000) });

{
  const p = phone();
  await p.open().setItem('login', SESSION);
  check('what is on disk does not contain the login', p.disk.get('login')?.includes('very-secret'), false);
  check('a long login with emoji comes back after a restart', await p.open().getItem('login'), SESSION);
}
{
  const p = phone();
  check('nothing saved = null', await p.open().getItem('login'), null);
}
{
  const p = phone();
  const s = p.open();
  await s.setItem('login', SESSION);
  await s.removeItem('login');
  check('removed = gone from disk', p.disk.has('login'), false);
  check('removed = gone when read', await s.getItem('login'), null);
}
{
  const p = phone();
  p.disk.set('login', SESSION); // saved by an older den., before encryption
  check('an older, readable login still works', await p.open().getItem('login'), SESSION);
  check('and is encrypted on disk straight away', p.disk.get('login')?.includes('very-secret'), false);
  check('and still opens after a restart', await p.open().getItem('login'), SESSION);
}
{
  const p = phone();
  await p.open().setItem('login', SESSION);
  p.vault.key = null; // e.g. files copied to a new phone; the key never leaves the old one
  check('key gone = signed out, no crash', await p.open().getItem('login'), null);
  check('and the useless copy is deleted', p.disk.has('login'), false);
}
{
  const p = phone();
  await p.open().setItem('login', SESSION);
  const saved = p.disk.get('login')!;
  p.disk.set('login', saved.slice(0, -8) + 'AAAAAAA=');
  check('a tampered login is refused', await p.open().getItem('login'), null);
}
{
  const p = phone();
  await p.open().setItem('login', SESSION);
  p.vault.broken = true;
  check('keystore hiccup = null, no crash', await p.open().getItem('login'), null);
  check('but the login is kept for next time', p.disk.has('login'), true);
  p.vault.broken = false;
  check('and works once the keystore is back', await p.open().getItem('login'), SESSION);
}
{
  const p = phone();
  p.disk.set('login', 'old readable very-secret');
  p.vault.broken = true;
  const s = p.open();
  await s.setItem('login', SESSION);
  check("can't encrypt = nothing readable on disk", p.disk.has('login'), false);
  check('but still signed in until den. closes', await s.getItem('login'), SESSION);
  await s.removeItem('login');
  check('and signing out clears that too', await s.getItem('login'), null);
}
{
  const p = phone();
  const s = p.open();
  await Promise.all([s.setItem('a', 'one'), s.setItem('b', 'two')]);
  check('two saves at once make only one key', p.vault.writes, 1);
  const again = p.open();
  check('and both can be read back', `${await again.getItem('a')} ${await again.getItem('b')}`, 'one two');
}

console.log(failed ? `\n${failed} FAILED` : '\nAll good.');
process.exit(failed ? 1 : 0);
