import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";

import { ApiError } from "./errors";
import {
  createMemoryTokenStore,
  createWatchlistHandlers,
  proxyError,
  TEST_WATCHLIST_BASE_URL,
} from "./testing";
import { server } from "./testing/server";
import { createWatchlistClient } from "./watchlist-client";

const url = (path: string) => `${TEST_WATCHLIST_BASE_URL}${path}`;

// Records every request that reaches the fake API, in order.
function recordRequests() {
  const requests: Request[] = [];
  server.events.on("request:start", ({ request }) => {
    requests.push(request.clone());
  });
  return requests;
}

const signUps = (requests: Request[]) =>
  requests.filter((r) => r.method === "POST" && r.url.endsWith("/v1/user"));

beforeEach(() => {
  server.use(...createWatchlistHandlers());
  return () => {
    server.events.removeAllListeners();
  };
});

describe("the anonymous user", () => {
  it("is created on the first call and its token stored", async () => {
    const tokenStore = createMemoryTokenStore();
    const client = createWatchlistClient(TEST_WATCHLIST_BASE_URL, { tokenStore });

    await expect(client.getWatchlist()).resolves.toEqual({ items: [] });
    expect(tokenStore.token).toMatch(/^wl_/);
  });

  it("is created once when several calls start together", async () => {
    const requests = recordRequests();
    const client = createWatchlistClient(TEST_WATCHLIST_BASE_URL, {
      tokenStore: createMemoryTokenStore(),
    });

    await Promise.all([
      client.getWatchlist(),
      client.getPreferences(),
      client.getUser(),
    ]);

    expect(signUps(requests)).toHaveLength(1);
  });

  it("reuses a stored token instead of signing up again", async () => {
    const tokenStore = createMemoryTokenStore();
    await createWatchlistClient(TEST_WATCHLIST_BASE_URL, { tokenStore }).addToWatchlist(
      "bitcoin",
    );

    // A new client, as after an app restart, with the same store.
    const requests = recordRequests();
    const restarted = createWatchlistClient(TEST_WATCHLIST_BASE_URL, { tokenStore });

    await expect(restarted.getWatchlist()).resolves.toMatchObject({
      items: [{ coinId: "bitcoin" }],
    });
    expect(signUps(requests)).toHaveLength(0);
    expect(requests[0].headers.get("Authorization")).toBe(`Bearer ${tokenStore.token}`);
  });

  it("tries to sign up again after a failed attempt", async () => {
    server.use(
      http.post(url("/v1/user"), () => HttpResponse.error(), { once: true }),
    );
    const client = createWatchlistClient(TEST_WATCHLIST_BASE_URL, {
      tokenStore: createMemoryTokenStore(),
    });

    await expect(client.getWatchlist()).rejects.toMatchObject({ kind: "network" });
    await expect(client.getWatchlist()).resolves.toEqual({ items: [] });
  });
});

describe("a token the API no longer accepts", () => {
  it("is replaced by a new user and the request retried once", async () => {
    const tokenStore = createMemoryTokenStore("wl_deleted_elsewhere");
    const client = createWatchlistClient(TEST_WATCHLIST_BASE_URL, { tokenStore });

    await expect(client.getWatchlist()).resolves.toEqual({ items: [] });
    expect(tokenStore.token).toMatch(/^wl_test_token_/);
  });

  it("is replaced once when several calls fail with it", async () => {
    const requests = recordRequests();
    const client = createWatchlistClient(TEST_WATCHLIST_BASE_URL, {
      tokenStore: createMemoryTokenStore("wl_deleted_elsewhere"),
    });

    await Promise.all([client.getWatchlist(), client.getPreferences()]);

    expect(signUps(requests)).toHaveLength(1);
  });

  it("surfaces a second 401 instead of looping", async () => {
    server.use(
      http.get(url("/v1/watchlist"), () => proxyError(401, "unauthorized")),
    );
    const requests = recordRequests();
    const client = createWatchlistClient(TEST_WATCHLIST_BASE_URL, {
      tokenStore: createMemoryTokenStore(),
    });

    await expect(client.getWatchlist()).rejects.toMatchObject({ status: 401 });
    expect(requests.filter((r) => r.url.endsWith("/v1/watchlist"))).toHaveLength(2);
  });
});

describe("watchlist writes", () => {
  it("adds and removes coins, oldest first, idempotently", async () => {
    const client = createWatchlistClient(TEST_WATCHLIST_BASE_URL, {
      tokenStore: createMemoryTokenStore(),
    });

    await client.addToWatchlist("bitcoin");
    await client.addToWatchlist("solana");
    await client.addToWatchlist("bitcoin");
    await client.removeFromWatchlist("cardano");

    const { items } = await client.getWatchlist();
    expect(items.map((item) => item.coinId)).toEqual(["bitcoin", "solana"]);

    await client.removeFromWatchlist("bitcoin");
    await expect(client.getWatchlist()).resolves.toMatchObject({
      items: [{ coinId: "solana" }],
    });
  });

  it("reports a full watchlist by its code", async () => {
    server.use(
      http.put(url("/v1/watchlist/:coinId"), () =>
        proxyError(409, "watchlist_full"),
      ),
    );
    const client = createWatchlistClient(TEST_WATCHLIST_BASE_URL, {
      tokenStore: createMemoryTokenStore(),
    });

    const error = await client.addToWatchlist("bitcoin").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, code: "watchlist_full" });
  });

  it("treats a write that returns a body as an invalid response", async () => {
    server.use(
      http.put(url("/v1/watchlist/:coinId"), () => HttpResponse.json({ ok: true })),
    );
    const client = createWatchlistClient(TEST_WATCHLIST_BASE_URL, {
      tokenStore: createMemoryTokenStore(),
    });

    await expect(client.addToWatchlist("bitcoin")).rejects.toMatchObject({
      kind: "invalid-response",
    });
  });
});

describe("preferences", () => {
  it("returns defaults, then the full preferences after a patch", async () => {
    const requests = recordRequests();
    const client = createWatchlistClient(TEST_WATCHLIST_BASE_URL, {
      tokenStore: createMemoryTokenStore(),
    });

    await expect(client.getPreferences()).resolves.toEqual({
      currency: "gbp",
      theme: "system",
    });
    await expect(client.updatePreferences({ theme: "dark" })).resolves.toEqual({
      currency: "gbp",
      theme: "dark",
    });

    const patch = requests.find((r) => r.method === "PATCH");
    expect(patch?.headers.get("Content-Type")).toBe("application/json");
    await expect(patch?.json()).resolves.toEqual({ theme: "dark" });
  });
});

describe("deleteUser", () => {
  it("forgets the token, so the next call starts a new user", async () => {
    const tokenStore = createMemoryTokenStore();
    const client = createWatchlistClient(TEST_WATCHLIST_BASE_URL, { tokenStore });
    const first = await client.getUser();

    await client.deleteUser();
    expect(tokenStore.token).toBeNull();

    const second = await client.getUser();
    expect(second.id).not.toBe(first.id);
  });
});
