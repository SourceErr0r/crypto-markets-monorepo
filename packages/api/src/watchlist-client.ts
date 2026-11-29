import { z } from "zod";

import { ApiError } from "./errors";
import { createRequest, DEFAULT_TIMEOUT_MS, type RequestOptions } from "./request";
import {
  createUserResponseSchema,
  type Preferences,
  type PreferencesPatch,
  preferencesSchema,
  type User,
  userSchema,
  type Watchlist,
  watchlistSchema,
} from "./watchlist-schemas";

// Where the app keeps its token: SecureStore on mobile, localStorage on web.
// Async so either fits; this package stays free of platform code.
export type TokenStore = {
  get(): Promise<string | null>;
  set(token: string): Promise<void>;
  clear(): Promise<void>;
};

export type WatchlistClient = ReturnType<typeof createWatchlistClient>;

// Writes answer 204 with no body.
const noContent = z.undefined();

function isUnauthorized(error: unknown) {
  return error instanceof ApiError && error.status === 401;
}

// `baseUrl` is the watchlist API (apps/api, contract in docs/watchlist-api.md).
// The client manages the anonymous user itself: the first call creates one,
// and a token the API no longer accepts is replaced with a new user.
export function createWatchlistClient(
  baseUrl: string,
  {
    tokenStore,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  }: { tokenStore: TokenStore; timeoutMs?: number },
) {
  const request = createRequest(baseUrl, timeoutMs);

  // The token every request uses, as one shared promise: requests that start
  // together (say the watchlist and preferences on launch) wait for the same
  // user instead of each creating one.
  let token: Promise<string> | null = null;
  // The resolved value of `token`, so a 401 can be checked synchronously.
  let knownToken: string | null = null;

  function track(next: Promise<string>) {
    const tracked: Promise<string> = next.then(
      (value) => {
        knownToken = value;
        return value;
      },
      (error: unknown) => {
        // A failed sign-up (offline, rate-limited) shouldn't stick: the next
        // request tries again. Unless a newer attempt has already replaced it.
        if (token === tracked) token = null;
        throw error;
      },
    );
    token = tracked;
    return tracked;
  }

  async function createUser() {
    const created = await request("/v1/user", createUserResponseSchema, {
      method: "POST",
    });
    await tokenStore.set(created.token);
    return created.token;
  }

  async function loadOrCreateToken() {
    return (await tokenStore.get()) || createUser();
  }

  function currentToken() {
    return token ?? track(loadOrCreateToken());
  }

  // The API rejected `rejected` (the user was deleted from another device,
  // say). The first request to notice starts a new user; requests that fail
  // with the same token afterwards wait for that one instead of making more.
  function replaceToken(rejected: string) {
    if (knownToken === rejected) {
      knownToken = null;
      track(tokenStore.clear().then(createUser));
    }
    return currentToken();
  }

  async function authed<T>(
    path: string,
    schema: z.ZodType<T>,
    options: RequestOptions = {},
  ): Promise<T> {
    const send = (value: string) =>
      request(path, schema, {
        ...options,
        headers: { ...options.headers, Authorization: `Bearer ${value}` },
      });

    const used = await currentToken();
    try {
      return await send(used);
    } catch (error) {
      if (!isUnauthorized(error)) throw error;
      // One retry with a new user. A second 401 is a real problem, not a
      // stale token, so it surfaces instead of looping.
      return send(await replaceToken(used));
    }
  }

  async function getUser(signal?: AbortSignal): Promise<User> {
    return authed("/v1/user", userSchema, { signal });
  }

  // Deletes the user and everything they saved. The next call starts a new
  // anonymous user.
  async function deleteUser(): Promise<void> {
    await authed("/v1/user", noContent, { method: "DELETE" });
    token = null;
    knownToken = null;
    await tokenStore.clear();
  }

  async function getWatchlist(signal?: AbortSignal): Promise<Watchlist> {
    return authed("/v1/watchlist", watchlistSchema, { signal });
  }

  // Idempotent: adding a coin that's already there, or removing one that
  // isn't, still succeeds, so a retried write is safe.
  async function addToWatchlist(coinId: string): Promise<void> {
    await authed(`/v1/watchlist/${encodeURIComponent(coinId)}`, noContent, {
      method: "PUT",
    });
  }

  async function removeFromWatchlist(coinId: string): Promise<void> {
    await authed(`/v1/watchlist/${encodeURIComponent(coinId)}`, noContent, {
      method: "DELETE",
    });
  }

  async function getPreferences(signal?: AbortSignal): Promise<Preferences> {
    return authed("/v1/preferences", preferencesSchema, { signal });
  }

  // Returns the full preferences after the update.
  async function updatePreferences(patch: PreferencesPatch): Promise<Preferences> {
    return authed("/v1/preferences", preferencesSchema, {
      method: "PATCH",
      body: patch,
    });
  }

  return {
    getUser,
    deleteUser,
    getWatchlist,
    addToWatchlist,
    removeFromWatchlist,
    getPreferences,
    updatePreferences,
  };
}
