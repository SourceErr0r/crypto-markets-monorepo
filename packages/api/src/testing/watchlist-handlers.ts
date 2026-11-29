import { http, HttpResponse } from "msw";

import type { TokenStore } from "../watchlist-client";
import {
  coinIdSchema,
  DEFAULT_PREFERENCES,
  type Preferences,
  preferencesPatchSchema,
  WATCHLIST_MAX_ITEMS,
} from "../watchlist-schemas";
import { proxyError } from "./handlers";

// Base URL for the watchlist API in tests, distinct from the proxy's.
export const TEST_WATCHLIST_BASE_URL = "https://watchlist.test";

type FakeUser = {
  id: string;
  createdAt: string;
  // coinId → addedAt. A Map keeps insertion order: oldest first, like the API.
  watchlist: Map<string, string>;
  preferences: Preferences;
};

// An in-memory watchlist API that follows docs/watchlist-api.md closely
// enough for client and UI tests. Each call starts with no users, so install
// it per test: `server.use(...createWatchlistHandlers())`.
export function createWatchlistHandlers(baseUrl = TEST_WATCHLIST_BASE_URL) {
  const users = new Map<string, FakeUser>();
  let created = 0;

  function userFor(request: Request) {
    const header = request.headers.get("Authorization") ?? "";
    return users.get(header.replace(/^Bearer /, ""));
  }

  const unauthorized = () => {
    const response = proxyError(401, "unauthorized");
    response.headers.set("WWW-Authenticate", "Bearer");
    return response;
  };

  const userBody = (user: FakeUser) => ({
    id: user.id,
    createdAt: user.createdAt,
    anonymous: true,
  });

  return [
    http.post(`${baseUrl}/v1/user`, () => {
      created += 1;
      const token = `wl_test_token_${created}`;
      const user: FakeUser = {
        id: `user-${created}`,
        createdAt: "2026-11-27T14:03:00.000Z",
        watchlist: new Map(),
        preferences: { ...DEFAULT_PREFERENCES },
      };
      users.set(token, user);
      return HttpResponse.json({ token, user: userBody(user) }, { status: 201 });
    }),
    http.get(`${baseUrl}/v1/user`, ({ request }) => {
      const user = userFor(request);
      return user ? HttpResponse.json(userBody(user)) : unauthorized();
    }),
    http.delete(`${baseUrl}/v1/user`, ({ request }) => {
      const user = userFor(request);
      if (!user) return unauthorized();
      // Every token for the user stops working.
      for (const [token, owner] of users) {
        if (owner === user) users.delete(token);
      }
      return new HttpResponse(null, { status: 204 });
    }),
    http.get(`${baseUrl}/v1/watchlist`, ({ request }) => {
      const user = userFor(request);
      if (!user) return unauthorized();
      const items = [...user.watchlist].map(([coinId, addedAt]) => ({
        coinId,
        addedAt,
      }));
      return HttpResponse.json({ items });
    }),
    http.put(`${baseUrl}/v1/watchlist/:coinId`, ({ request, params }) => {
      const user = userFor(request);
      if (!user) return unauthorized();
      const coinId = coinIdSchema.safeParse(params.coinId);
      if (!coinId.success) return proxyError(400, "invalid_request");
      if (!user.watchlist.has(coinId.data)) {
        if (user.watchlist.size >= WATCHLIST_MAX_ITEMS) {
          return proxyError(409, "watchlist_full");
        }
        user.watchlist.set(coinId.data, new Date().toISOString());
      }
      return new HttpResponse(null, { status: 204 });
    }),
    http.delete(`${baseUrl}/v1/watchlist/:coinId`, ({ request, params }) => {
      const user = userFor(request);
      if (!user) return unauthorized();
      user.watchlist.delete(String(params.coinId));
      return new HttpResponse(null, { status: 204 });
    }),
    http.get(`${baseUrl}/v1/preferences`, ({ request }) => {
      const user = userFor(request);
      return user ? HttpResponse.json(user.preferences) : unauthorized();
    }),
    http.patch(`${baseUrl}/v1/preferences`, async ({ request }) => {
      const user = userFor(request);
      if (!user) return unauthorized();
      const patch = preferencesPatchSchema.safeParse(
        await request.json().catch(() => null),
      );
      if (!patch.success) return proxyError(400, "invalid_request");
      user.preferences = { ...user.preferences, ...patch.data };
      return HttpResponse.json(user.preferences);
    }),
  ];
}

// A TokenStore kept in memory, standing in for SecureStore or localStorage.
export function createMemoryTokenStore(
  initial: string | null = null,
): TokenStore & { token: string | null } {
  return {
    token: initial,
    async get() {
      return this.token;
    },
    async set(token) {
      this.token = token;
    },
    async clear() {
      this.token = null;
    },
  };
}
