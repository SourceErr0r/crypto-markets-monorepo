import type { TokenStore } from "@crypto-markets/api";

// The watchlist API token is the user's only credential: anyone holding it can
// read and change their watchlist. The browser has no keychain, so it lives in
// localStorage, which any script on this origin can read. That's acceptable
// for an anonymous watchlist; an HttpOnly cookie would hide it from scripts but
// needs the API on the same site as the app.
const TOKEN_KEY = "watchlist.token";

// localStorage can throw (storage blocked, some private modes). Then keep the
// token in memory: the watchlist works until the tab closes, instead of not
// at all.
export function createBrowserTokenStore(
  storage: () => Storage = () => localStorage,
): TokenStore {
  let memoryToken: string | null = null;

  return {
    async get() {
      try {
        return storage().getItem(TOKEN_KEY);
      } catch {
        return memoryToken;
      }
    },
    async set(token) {
      memoryToken = token;
      try {
        storage().setItem(TOKEN_KEY, token);
      } catch {
        // Kept in memory above.
      }
    },
    async clear() {
      memoryToken = null;
      try {
        storage().removeItem(TOKEN_KEY);
      } catch {
        // Nothing stored to remove.
      }
    },
  };
}
