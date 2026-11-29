// Shared API layer: typed clients for the API proxy and the watchlist API,
// and TanStack Query hooks.
export { createApiClient, MIN_SEARCH_LENGTH, type ApiClient } from "./client";
export { ApiClientProvider, useApiClient } from "./client-context";
export { CURRENCY_CODES, type CurrencyCode } from "./currencies";
export {
  ApiError,
  isRetryable,
  type ApiErrorKind,
  type DisplayError,
  type DisplayErrorKind,
} from "./errors";
export { retryDelay, shouldRetry } from "./retry";
export {
  createWatchlistClient,
  type TokenStore,
  type WatchlistClient,
} from "./watchlist-client";
export {
  useWatchlistClient,
  WatchlistClientProvider,
} from "./watchlist-client-context";
export {
  DEFAULT_PREFERENCES,
  THEMES,
  WATCHLIST_MAX_ITEMS,
  type Preferences,
  type PreferencesPatch,
  type Theme,
  type User,
  type Watchlist,
} from "./watchlist-schemas";
export type {
  Cryptocurrency,
  CryptocurrencyDetails,
  CryptocurrencySearchResult,
  HistoryDays,
  PriceHistoryPoint,
} from "./types";
export {
  ALL_MARKETS_MAX_PAGES,
  ALL_MARKETS_PAGE_SIZE,
  useAllMarkets,
} from "./hooks/use-all-markets";
export { useCryptocurrencies } from "./hooks/use-cryptocurrencies";
export { useCryptocurrencyDetails } from "./hooks/use-cryptocurrency-details";
export { useCryptocurrencySearch } from "./hooks/use-cryptocurrency-search";
export { usePriceHistory } from "./hooks/use-price-history";
export { usePreferences, useUpdatePreferences } from "./hooks/use-preferences";
export {
  useAddToWatchlist,
  useRemoveFromWatchlist,
  useToggleWatchlist,
  useWatchlist,
  useWatchlistMarkets,
} from "./hooks/use-watchlist";
