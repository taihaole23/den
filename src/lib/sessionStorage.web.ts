// Where the sign-in session is saved on the WEBSITE: the browser's localStorage, which is
// Supabase's normal way. Browsers have no Keystore to hide a key in, so encrypting here would
// only look safer: the key would sit right next to the login.

import AsyncStorage from '@react-native-async-storage/async-storage';

export const sessionStorage = AsyncStorage;
