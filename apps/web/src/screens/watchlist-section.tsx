"use client";

import { useWatchlistMarkets } from "@crypto-markets/api";

import { CoinRow } from "@/components/coin-row";
import { Empty, Loading, RefreshFailedNotice } from "@/components/status";
import { CURRENCY } from "@/constants";
import { CoinDetailsPanel } from "@/screens/coin-details-panel";
import { formatCompact, formatPrice } from "@/utils/format";

// The user's watched coins, above the top 10. Its loading, empty and error
// states stay inside the section, so the top 10 works whatever happens to the
// watchlist API.
export function WatchlistSection() {
  const { coins, error, isLoading, refresh } = useWatchlistMarkets(CURRENCY);

  return (
    <section aria-labelledby="watchlist-heading">
      <h2 id="watchlist-heading">Watchlist</h2>
      {coins.length > 0 ? (
        <>
          {/* A background refresh failed: keep the coins, say they may be old. */}
          {error ? <RefreshFailedNotice error={error} /> : null}
          <ol className="coin-list" aria-labelledby="watchlist-heading">
            {/* Numbered within the watchlist (coins arrive by market cap):
                1, 2, 3 reads better here than global ranks like 1, 14, 2381. */}
            {coins.map((coin, index) => (
              <CoinRow
                key={coin.id}
                name={coin.name}
                symbol={coin.symbol}
                image={coin.image}
                rank={index + 1}
                details={<CoinDetailsPanel id={coin.id} />}
              >
                <span>{formatPrice(coin.current_price, CURRENCY)}</span>
                <span className="muted">
                  {formatCompact(coin.market_cap, CURRENCY)}
                </span>
              </CoinRow>
            ))}
          </ol>
        </>
      ) : isLoading ? (
        <Loading>Loading your watchlist…</Loading>
      ) : error ? (
        // Own copy: the shared error messages talk about market data.
        <div className="status" role="alert">
          <p>
            {error.kind === "offline"
              ? "Can't connect to load your watchlist."
              : "Couldn't load your watchlist."}
          </p>
          <button
            type="button"
            aria-label="Try loading your watchlist again"
            onClick={refresh}
          >
            Try again
          </button>
        </div>
      ) : (
        <Empty>Star a coin to follow it here.</Empty>
      )}
    </section>
  );
}
