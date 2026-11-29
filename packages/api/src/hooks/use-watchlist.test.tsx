import { act, renderHook, waitFor } from "@testing-library/react";
import { delay, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";

import { createApiClient } from "../client";
import {
  createMemoryTokenStore,
  createWatchlistHandlers,
  proxyError,
  TEST_BASE_URL,
  TEST_WATCHLIST_BASE_URL,
} from "../testing";
import { server } from "../testing/server";
import { createWatchlistClient } from "../watchlist-client";
import { createWatchlistWrapper } from "./test-wrapper";
import {
  useAddToWatchlist,
  useRemoveFromWatchlist,
  useToggleWatchlist,
  useWatchlist,
  useWatchlistMarkets,
} from "./use-watchlist";

// These run the real clients against the in-memory watchlist API and the mock
// proxy, so optimistic updates are checked against what the API ends up with.
const api = createApiClient(TEST_BASE_URL);
const coinUrl = `${TEST_WATCHLIST_BASE_URL}/v1/watchlist/:coinId`;

let watchlistClient: ReturnType<typeof createWatchlistClient>;

beforeEach(() => {
  server.use(...createWatchlistHandlers());
  watchlistClient = createWatchlistClient(TEST_WATCHLIST_BASE_URL, {
    tokenStore: createMemoryTokenStore(),
  });
});

function renderWatchlist(coinId = "bitcoin") {
  const { Wrapper } = createWatchlistWrapper(watchlistClient, api);
  return renderHook(
    () => ({
      list: useWatchlist(),
      markets: useWatchlistMarkets("usd"),
      add: useAddToWatchlist(coinId),
      remove: useRemoveFromWatchlist(coinId),
    }),
    { wrapper: Wrapper },
  );
}

const savedIds = async () =>
  (await watchlistClient.getWatchlist()).items.map((item) => item.coinId);

describe("useWatchlistMarkets", () => {
  it("finishes loading with no coins for an empty watchlist", async () => {
    const markets: Request[] = [];
    server.events.on("request:start", ({ request }) => {
      if (request.url.includes("/coins/markets")) markets.push(request);
    });
    const { result } = renderWatchlist();

    await waitFor(() => expect(result.current.markets.isLoading).toBe(false));
    expect(result.current.markets.coins).toEqual([]);
    expect(markets).toHaveLength(0);
    server.events.removeAllListeners();
  });

  it("shows prices for the saved coins", async () => {
    await watchlistClient.addToWatchlist("ethereum");
    const { result } = renderWatchlist();

    await waitFor(() =>
      expect(result.current.markets.coins.map((coin) => coin.id)).toEqual(["ethereum"]),
    );
    expect(result.current.markets.updatedAt).not.toBeNull();
  });
});

describe("adding and removing", () => {
  it("shows an added coin before the API confirms it", async () => {
    server.use(
      http.put(coinUrl, async () => {
        await delay(50);
      }),
    );
    const { result } = renderWatchlist();
    await waitFor(() => expect(result.current.list.isLoading).toBe(false));

    act(() => result.current.add.add());

    await waitFor(() => expect(result.current.list.coinIds).toEqual(["bitcoin"]));
    expect(result.current.add.isPending).toBe(true);
    await waitFor(() =>
      expect(result.current.markets.coins.map((coin) => coin.id)).toEqual(["bitcoin"]),
    );
    await waitFor(() => expect(result.current.add.isPending).toBe(false));
    expect(await savedIds()).toEqual(["bitcoin"]);
  });

  it("drops a removed coin from the prices at once", async () => {
    await watchlistClient.addToWatchlist("bitcoin");
    await watchlistClient.addToWatchlist("ethereum");
    const { result } = renderWatchlist();
    await waitFor(() => expect(result.current.markets.coins).toHaveLength(2));

    act(() => result.current.remove.remove());

    await waitFor(() =>
      expect(result.current.markets.coins.map((coin) => coin.id)).toEqual(["ethereum"]),
    );
  });

  it("undoes only the failed coin while other writes are still running", async () => {
    // Ethereum's add is slow, so the list isn't refetched when Bitcoin fails:
    // only the rollback can take Bitcoin off.
    server.use(
      http.put(coinUrl, async ({ params }) => {
        if (params.coinId === "bitcoin") return proxyError(409, "watchlist_full");
        await delay(100);
      }),
    );
    const { Wrapper } = createWatchlistWrapper(watchlistClient, api);
    const { result } = renderHook(
      () => ({
        list: useWatchlist(),
        addBitcoin: useAddToWatchlist("bitcoin"),
        addEthereum: useAddToWatchlist("ethereum"),
      }),
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(result.current.list.isLoading).toBe(false));

    act(() => result.current.addEthereum.add());
    act(() => result.current.addBitcoin.add());

    await waitFor(() =>
      expect(result.current.addBitcoin.error?.kind).toBe("watchlist-full"),
    );
    expect(result.current.addEthereum.isPending).toBe(true);
    expect(result.current.list.coinIds).toEqual(["ethereum"]);
  });

  it("sends writes for one coin in order, so a slow add can't undo a later remove", async () => {
    // The first PUT is slow; the fake API then handles it as usual.
    server.use(
      http.put(
        coinUrl,
        async () => {
          await delay(100);
        },
        { once: true },
      ),
    );
    const { result } = renderWatchlist();
    await waitFor(() => expect(result.current.list.isLoading).toBe(false));

    act(() => result.current.add.add());
    act(() => result.current.remove.remove());

    // The screen shows the latest choice straight away.
    await waitFor(() => expect(result.current.list.coinIds).toEqual([]));
    await waitFor(() => {
      expect(result.current.add.isPending).toBe(false);
      expect(result.current.remove.isPending).toBe(false);
    });
    expect(await savedIds()).toEqual([]);
    expect(result.current.list.coinIds).toEqual([]);
  });
});

describe("useToggleWatchlist", () => {
  function renderToggle() {
    const { Wrapper } = createWatchlistWrapper(watchlistClient, api);
    return renderHook(() => useToggleWatchlist("bitcoin"), { wrapper: Wrapper });
  }

  it("adds the coin, then removes it", async () => {
    const { result } = renderToggle();
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.isWatched).toBe(false);

    act(() => result.current.toggle());
    await waitFor(() => expect(result.current.isWatched).toBe(true));
    await waitFor(async () => expect(await savedIds()).toEqual(["bitcoin"]));

    act(() => result.current.toggle());
    await waitFor(() => expect(result.current.isWatched).toBe(false));
    await waitFor(async () => expect(await savedIds()).toEqual([]));
  });

  it("reports a failed write until a later write succeeds", async () => {
    server.use(http.put(coinUrl, () => proxyError(409, "watchlist_full"), { once: true }));
    const { result } = renderToggle();
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => result.current.toggle());

    await waitFor(() => expect(result.current.error?.kind).toBe("watchlist-full"));
    expect(result.current.errorKey).toBeGreaterThan(0);
    // Rolled back, so the next tap adds again.
    expect(result.current.isWatched).toBe(false);

    act(() => result.current.toggle());

    await waitFor(() => expect(result.current.isWatched).toBe(true));
    await waitFor(() => expect(result.current.error).toBeNull());
  });

  it("ignores a failed add once a later remove has gone through", async () => {
    server.use(
      http.put(
        coinUrl,
        async () => {
          await delay(50);
          return proxyError(409, "watchlist_full");
        },
        { once: true },
      ),
    );
    const { result } = renderToggle();
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => result.current.toggle());
    await waitFor(() => expect(result.current.isWatched).toBe(true));
    act(() => result.current.toggle());

    await waitFor(async () => expect(await savedIds()).toEqual([]));
    await waitFor(() => expect(result.current.isWatched).toBe(false));
    expect(result.current.error).toBeNull();
  });

  it("reports at once, without writing, when the watchlist couldn't load", async () => {
    const writes: Request[] = [];
    server.events.on("request:start", ({ request }) => {
      if (request.method === "PUT") writes.push(request);
    });
    server.use(
      http.get(`${TEST_WATCHLIST_BASE_URL}/v1/watchlist`, () => proxyError(503, "unavailable")),
    );
    const { result } = renderToggle();
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBeNull();

    act(() => result.current.toggle());

    expect(result.current.error?.kind).toBe("unavailable");
    expect(result.current.errorKey).toBeGreaterThan(0);
    expect(result.current.isWatched).toBe(false);
    expect(writes).toHaveLength(0);
    server.events.removeAllListeners();
  });
});
