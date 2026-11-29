"use client";

import {
  ApiClientProvider,
  createApiClient,
  createWatchlistClient,
  retryDelay,
  shouldRetry,
  WatchlistClientProvider,
} from "@crypto-markets/api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import { createBrowserTokenStore } from "@/utils/token-store";

// The browser talks to our API proxy (apps/proxy), which holds the CoinGecko
// key. Not a secret: NEXT_PUBLIC_* values are inlined into the bundle at build
// time. Without it, use `pnpm proxy` (wrangler dev) on this machine.
const apiClient = createApiClient(
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8787",
);

// The watchlist API (apps/api, `pnpm api`). The client signs up an anonymous
// user on first use and keeps the token in localStorage. Nothing reads storage
// until a watchlist query runs, and queries only run in the browser.
const watchlistClient = createWatchlistClient(
  process.env.NEXT_PUBLIC_WATCHLIST_API_URL || "http://localhost:8788",
  { tokenStore: createBrowserTokenStore() },
);

function createQueryClient() {
  // Same defaults as mobile: each query sets its own staleTime (this is the
  // fallback), and the retry policy comes from the shared API package.
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 5 * 60 * 1000,
        retry: shouldRetry,
        retryDelay,
      },
    },
  });
}

// Client components still render once on the server. A module-level
// QueryClient would be one cache shared by every request there, so create it
// per mount instead; useState keeps the same instance across re-renders.
export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createQueryClient);

  return (
    <ApiClientProvider client={apiClient}>
      <WatchlistClientProvider client={watchlistClient}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </WatchlistClientProvider>
    </ApiClientProvider>
  );
}
