import type { TokenStore } from "@crypto-markets/api";
import * as SecureStore from "expo-secure-store";

// The watchlist API token is the user's only credential: anyone holding it can
// read and change their watchlist. SecureStore keeps it in the iOS Keychain
// and in Android storage encrypted with a Keystore key, not in plain storage.
const TOKEN_KEY = "watchlist.token";

export const secureTokenStore: TokenStore = {
  get: () => SecureStore.getItemAsync(TOKEN_KEY),
  set: (token) => SecureStore.setItemAsync(TOKEN_KEY, token),
  clear: () => SecureStore.deleteItemAsync(TOKEN_KEY),
};
