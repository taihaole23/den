// A small safe for the saved login. The phone keeps two things in two places:
//   - the KEY: in Android's Keystore (via expo-secure-store). It never leaves this phone.
//   - the LOGIN, scrambled with that key: in normal app storage. Too long for the Keystore
//     itself, which is only meant for short values.
// Someone who copies the app's files gets the scrambled half, which is useless alone.
//
// This file is only the rules; the real storage and encryption are handed in by
// sessionStorage.ts. That's what lets scripts/test-encrypted-storage.mts test it without a phone.

type Store = {
  getItem: (name: string) => Promise<string | null>;
  setItem: (name: string, value: string) => Promise<void>;
  removeItem: (name: string) => Promise<void>;
};

type Parts = {
  store: Store;
  keyVault: { read: () => Promise<string | null>; write: (key: string) => Promise<void> };
  cipher: {
    newKey: () => Promise<string>;
    encrypt: (text: string, key: string) => Promise<string>;
    decrypt: (sealed: string, key: string) => Promise<string>;
  };
};

// Marks a value as encrypted. Anything without it was saved by an older den.
const MARK = 'enc1:';

export function makeEncryptedStorage({ store, keyVault, cipher }: Parts): Store {
  // Only used if the phone's Keystore is broken: you stay signed in until den. closes,
  // and nothing readable is written to disk.
  const memory = new Map<string, string>();

  // Remembered as a promise, so two saves at the same moment share one key.
  let keyForSaving: Promise<string> | null = null;
  function getOrMakeKey() {
    keyForSaving ??= (async () => {
      const saved = await keyVault.read();
      if (saved) return saved;
      const fresh = await cipher.newKey();
      await keyVault.write(fresh);
      return fresh;
    })().catch((error) => {
      keyForSaving = null; // try again next time
      throw error;
    });
    return keyForSaving;
  }

  async function setItem(name: string, value: string) {
    let sealed: string;
    try {
      sealed = MARK + (await cipher.encrypt(value, await getOrMakeKey()));
    } catch {
      memory.set(name, value);
      await store.removeItem(name);
      return;
    }
    await store.setItem(name, sealed);
    memory.delete(name);
  }

  async function removeItem(name: string) {
    memory.delete(name);
    await store.removeItem(name);
  }

  async function getItem(name: string) {
    const inMemory = memory.get(name);
    if (inMemory !== undefined) return inMemory;

    const saved = await store.getItem(name);
    if (saved === null) return null;

    if (!saved.startsWith(MARK)) {
      await setItem(name, saved); // an older den. saved this readable: encrypt it now
      return saved;
    }

    let key: string | null;
    try {
      key = await keyVault.read();
    } catch {
      return null; // the Keystore had a bad moment: keep the login for next time
    }
    try {
      if (key) return await cipher.decrypt(saved.slice(MARK.length), key);
    } catch {
      // wrong key, or the saved text was changed: handled just below
    }
    await store.removeItem(name); // can never be opened again
    return null;
  }

  return { getItem, setItem, removeItem };
}
