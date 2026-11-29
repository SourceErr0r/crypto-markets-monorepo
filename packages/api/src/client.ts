import type { CurrencyCode } from "./currencies";
import { createRequest, DEFAULT_TIMEOUT_MS } from "./request";
import {
  cryptocurrencyDetailsSchema,
  marketsSchema,
  priceHistorySchema,
  searchResponseSchema,
} from "./schemas";
import type {
  Cryptocurrency,
  CryptocurrencyDetails,
  CryptocurrencySearchResult,
  HistoryDays,
  PriceHistoryPoint,
} from "./types";

// The proxy rejects shorter queries: they match almost everything and would
// each cost an uncached upstream call.
export const MIN_SEARCH_LENGTH = 2;

export type ApiClient = ReturnType<typeof createApiClient>;

// `baseUrl` is the API proxy (apps/proxy), which holds the CoinGecko key. Each
// app passes its own, so this package has no platform or env-var code.
export function createApiClient(
  baseUrl: string,
  { timeoutMs = DEFAULT_TIMEOUT_MS }: { timeoutMs?: number } = {},
) {
  const request = createRequest(baseUrl, timeoutMs);

  // One page of coins ranked by market cap. `page` is 1-based. The proxy
  // allows per_page 10, 50, 100 or 250 and pages 1-100.
  async function getMarkets(
    currency: CurrencyCode,
    { page, perPage }: { page: number; perPage: number },
    signal?: AbortSignal,
  ): Promise<Cryptocurrency[]> {
    const params = new URLSearchParams({
      vs_currency: currency,
      order: "market_cap_desc",
      per_page: String(perPage),
      page: String(page),
    });

    return request(`/coins/markets?${params.toString()}`, marketsSchema, {
      signal,
    });
  }

  // Market data for specific coins (the watchlist), ranked by market cap.
  // The proxy caps a request at 50 ids and returns them in one response, so
  // there is no paging. No ids means no request.
  async function getMarketsByIds(
    currency: CurrencyCode,
    ids: string[],
    signal?: AbortSignal,
  ): Promise<Cryptocurrency[]> {
    if (ids.length === 0) return [];

    const params = new URLSearchParams({
      vs_currency: currency,
      ids: ids.join(","),
    });
    return request(`/coins/markets?${params.toString()}`, marketsSchema, {
      signal,
    });
  }

  async function getTopCryptocurrencies(
    currency: CurrencyCode,
    signal?: AbortSignal,
  ): Promise<Cryptocurrency[]> {
    return getMarkets(currency, { page: 1, perPage: 10 }, signal);
  }

  // The proxy sets CoinGecko's detail flags itself and returns market data in
  // `currency` only.
  async function getCryptocurrencyDetails(
    coinId: string,
    currency: CurrencyCode,
    signal?: AbortSignal,
  ): Promise<CryptocurrencyDetails> {
    const params = new URLSearchParams({ vs_currency: currency });
    return request(
      `/coins/${encodeURIComponent(coinId)}?${params.toString()}`,
      cryptocurrencyDetailsSchema,
      { signal },
    );
  }

  async function getCryptocurrencyPriceHistory(
    coinId: string,
    currency: CurrencyCode,
    days: HistoryDays,
    signal?: AbortSignal,
  ): Promise<PriceHistoryPoint[]> {
    const params = new URLSearchParams({
      vs_currency: currency,
      days: String(days),
    });
    return request(
      `/coins/${encodeURIComponent(coinId)}/market_chart?${params.toString()}`,
      priceHistorySchema,
      { signal },
    );
  }

  async function searchCryptocurrencies(
    query: string,
    signal?: AbortSignal,
  ): Promise<CryptocurrencySearchResult[]> {
    const trimmedQuery = query.trim();

    if (trimmedQuery.length < MIN_SEARCH_LENGTH) {
      return [];
    }

    const params = new URLSearchParams({ query: trimmedQuery });
    return request(
      `/search?${params.toString()}`,
      searchResponseSchema,
      { signal },
    );
  }

  return {
    getMarkets,
    getMarketsByIds,
    getTopCryptocurrencies,
    getCryptocurrencyDetails,
    getCryptocurrencyPriceHistory,
    searchCryptocurrencies,
  };
}
