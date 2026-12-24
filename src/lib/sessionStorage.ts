// Where the sign-in session is saved on a PHONE: encrypted (see encryptedStorage.ts).
// The website uses sessionStorage.web.ts instead, because browsers have no Keystore.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

import { makeEncryptedStorage } from './encryptedStorage';

const KEY_NAME = 'den.sessionKey';

export const sessionStorage = makeEncryptedStorage({
  store: AsyncStorage,
  keyVault: {
    read: () => SecureStore.getItemAsync(KEY_NAME),
    write: (key) => SecureStore.setItemAsync(KEY_NAME, key),
  },
  // AES-256-GCM: scrambles the text and also notices if anyone changed it. A new random
  // starting value is made for every save by expo-crypto.
  cipher: {
    newKey: async () => (await AESEncryptionKey.generate()).encoded('base64'),
    encrypt: async (text, key) => {
      const sealed = await aesEncryptAsync(new TextEncoder().encode(text), await AESEncryptionKey.import(key, 'base64'));
      return sealed.combined('base64');
    },
    decrypt: async (sealed, key) => {
      const bytes = await aesDecryptAsync(AESSealedData.fromCombined(sealed), await AESEncryptionKey.import(key, 'base64'));
      return new TextDecoder().decode(bytes);
    },
  },
});
