import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";

import { useApiClient } from "../client-context";
import type { CurrencyCode } from "../currencies";
import { type DisplayError, toDisplayError } from "../errors";
import { retryDelay, shouldRetry } from "../retry";
import { useWatchlistClient } from "../watchlist-client-context";
import type { Watchlist } from "../watchlist-schemas";
import { newestUpdate } from "./updated-at";

const WATCHLIST_KEY = ["watchlist"] as const;
// Shared by every watchlist write, to ask "is any write still running?".
const WRITE_KEY = ["watchlist", "write"] as const;

// One user's data, also changed from their other devices, but read on every
// screen that shows a star. A minute keeps those reads from hitting D1 on
// every mount; pull-to-refresh and invalidation after writes cover the rest.
const WATCHLIST_STALE_TIME_MS = 60 * 1000;
// Same as the top 10: prices move, and the proxy absorbs the refetches.
const MARKETS_STALE_TIME_MS = 2 * 60 * 1000;

type WatchlistItem = Watchlist["items"][number];

// The watchlist with `coinId` set to `item`, or removed when `item` is
// undefined. Keeps the API's order: oldest first.
function withCoin(
  watchlist: Watchlist,
  coinId: string,
  item: WatchlistItem | undefined,
): Watchlist {
  const others = watchlist.items.filter((entry) => entry.coinId !== coinId);
  if (!item) return { items: others };
  return {
    items: [...others, item].sort((a, b) => a.addedAt.localeCompare(b.addedAt)),
  };
}

// The ids of the coins on the user's watchlist, oldest first.
export function useWatchlist() {
  const client = useWatchlistClient();
  const { data, error, errorUpdatedAt, isPending, isRefetching, refetch } =
    useQuery({
      queryKey: WATCHLIST_KEY,
      queryFn: ({ signal }) => client.getWatchlist(signal),
      staleTime: WATCHLIST_STALE_TIME_MS,
      select: (watchlist) => watchlist.items.map((item) => item.coinId),
    });

  return {
    coinIds: data ?? [],
    error: error ? toDisplayError(error) : null,
    errorUpdatedAt,
    isLoading: isPending,
    isRefreshing: isRefetching,
    refresh: () => void refetch(),
  };
}

// Market data for the watchlist's coins, ranked by market cap. Two requests:
// ids from the watchlist API, then prices from the proxy, which caches them
// for everyone watching the same set.
export function useWatchlistMarkets(currency: CurrencyCode) {
  const api = useApiClient();
  const watchlist = useWatchlist();
  // Sorted so the same set of coins is one cache entry, whatever the order.
  const ids = [...watchlist.coinIds].sort();

  const markets = useQuery({
    queryKey: ["watchlist-markets", currency, ids],
    queryFn: ({ signal }) => api.getMarketsByIds(currency, ids, signal),
    enabled: ids.length > 0,
    staleTime: MARKETS_STALE_TIME_MS,
    // Adding a coin changes the key. Keep showing the coins we have while the
    // new set loads, instead of a spinner over the whole section.
    placeholderData: keepPreviousData,
  });

  // A removed coin leaves at once, without waiting for the new set.
  const coins = (markets.data ?? []).filter((coin) => ids.includes(coin.id));
  const error = watchlist.error ?? (markets.error ? toDisplayError(markets.error) : null);

  return {
    coins,
    error,
    errorUpdatedAt: Math.max(watchlist.errorUpdatedAt, markets.errorUpdatedAt),
    updatedAt: markets.data
      ? newestUpdate(markets.data.map((coin) => coin.last_updated))
      : null,
    // An empty watchlist has nothing more to load.
    isLoading: watchlist.isLoading || (ids.length > 0 && markets.isPending),
    isRefreshing: watchlist.isRefreshing || markets.isRefetching,
    refresh: () => {
      watchlist.refresh();
      if (ids.length > 0) void markets.refetch();
    },
  };
}

// Adds or removes one coin, showing the change before the API confirms it.
//
// Writes for the same coin share a mutation scope, so they reach the API in
// the order they were made: a slow or retried PUT can't land after the DELETE
// that followed it and bring the coin back. Writes for different coins still
// run in parallel.
function useWatchlistWrite(coinId: string, watched: boolean) {
  const client = useWatchlistClient();
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationKey: WRITE_KEY,
    scope: { id: `watchlist:${coinId}` },
    mutationFn: () =>
      watched ? client.addToWatchlist(coinId) : client.removeFromWatchlist(coinId),
    // Writes are idempotent, so retrying one is safe. shouldRetry already
    // gives up on 400, 401 (after the client's own retry) and 409.
    retry: shouldRetry,
    retryDelay,
    onMutate: async () => {
      // A refetch in flight would overwrite the optimistic change.
      await queryClient.cancelQueries({ queryKey: WATCHLIST_KEY });
      const watchlist = queryClient.getQueryData<Watchlist>(WATCHLIST_KEY);
      const previous = watchlist?.items.find((item) => item.coinId === coinId);
      if (watchlist) {
        const item = watched
          ? (previous ?? { coinId, addedAt: new Date().toISOString() })
          : undefined;
        queryClient.setQueryData(WATCHLIST_KEY, withCoin(watchlist, coinId, item));
      }
      return { previous };
    },
    // Undo only this coin. Restoring a snapshot of the whole list would also
    // undo other coins changed since.
    onError: (_error, _variables, context) => {
      queryClient.setQueryData<Watchlist>(
        WATCHLIST_KEY,
        (watchlist) => watchlist && withCoin(watchlist, coinId, context?.previous),
      );
    },
    // Check with the API once the last write has finished. Refetching earlier
    // would replace optimistic changes still on their way.
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey: WRITE_KEY }) === 1) {
        void queryClient.invalidateQueries({ queryKey: WATCHLIST_KEY });
      }
    },
  });

  return {
    mutate: () => mutation.mutate(),
    error: mutation.error ? toDisplayError(mutation.error) : null,
    isPending: mutation.isPending,
    // When the latest write started (0 before any). Tells which of two writes
    // is newer, and gives each failure its own key.
    submittedAt: mutation.submittedAt,
  };
}

export function useAddToWatchlist(coinId: string) {
  const { mutate, ...state } = useWatchlistWrite(coinId, true);
  return { add: mutate, ...state };
}

export function useRemoveFromWatchlist(coinId: string) {
  const { mutate, ...state } = useWatchlistWrite(coinId, false);
  return { remove: mutate, ...state };
}

// Everything a star button needs for one coin: whether it's watched, a toggle,
// and the error from the latest tap.
export function useToggleWatchlist(coinId: string) {
  const queryClient = useQueryClient();
  const watchlist = useWatchlist();
  const add = useAddToWatchlist(coinId);
  const remove = useRemoveFromWatchlist(coinId);
  // The last tap that found no watchlist to change, with the load error at
  // the time: refetching clears the query's error while it runs.
  const [unloadedTap, setUnloadedTap] = useState<{
    at: number;
    error: DisplayError | null;
  }>({ at: 0, error: null });
  const isWatched = watchlist.coinIds.includes(coinId);

  const toggle = () => {
    // The watchlist couldn't load, so we don't know which way the tap should
    // go and can't show the change. Say so now, rather than after a write's
    // retries, and try loading again for the next tap.
    if (!queryClient.getQueryData(WATCHLIST_KEY)) {
      setUnloadedTap({ at: Date.now(), error: watchlist.error });
      watchlist.refresh();
      return;
    }
    if (isWatched) remove.remove();
    else add.add();
  };

  // Only the latest tap's result matters: an add that failed before a remove
  // that worked is old news.
  const latestWrite = add.submittedAt >= remove.submittedAt ? add : remove;
  const error =
    unloadedTap.at > latestWrite.submittedAt ? unloadedTap.error : latestWrite.error;

  return {
    isWatched,
    // Until the watchlist first loads, a tap could go either way.
    isLoading: watchlist.isLoading,
    toggle,
    error,
    // Changes with each tap that fails, so a screen can show each failure once
    // (e.g. as a Toast's key).
    errorKey: Math.max(unloadedTap.at, latestWrite.submittedAt),
  };
}
