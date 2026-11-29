import { createContext, useContext, type ReactNode } from "react";

import type { WatchlistClient } from "./watchlist-client";

// Separate from ApiClientProvider: a different API with its own base URL and
// token, and screens that don't use the watchlist don't need it.
const WatchlistClientContext = createContext<WatchlistClient | null>(null);

export function WatchlistClientProvider({
  client,
  children,
}: {
  client: WatchlistClient;
  children: ReactNode;
}) {
  return (
    <WatchlistClientContext.Provider value={client}>
      {children}
    </WatchlistClientContext.Provider>
  );
}

export function useWatchlistClient() {
  const client = useContext(WatchlistClientContext);
  if (!client) {
    throw new Error(
      "useWatchlistClient must be used inside a WatchlistClientProvider",
    );
  }
  return client;
}
