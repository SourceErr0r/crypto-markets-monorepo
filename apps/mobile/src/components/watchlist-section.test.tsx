import type { Cryptocurrency, DisplayError } from "@crypto-markets/api";
import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ComponentProps } from "react";

import { WatchlistSection } from "@/components/watchlist-section";

const bitcoin: Cryptocurrency = {
  id: "bitcoin",
  symbol: "btc",
  name: "Bitcoin",
  image: "https://example.com/bitcoin.png",
  market_cap_rank: 1,
  current_price: 65000,
  total_volume: 30000000000,
  market_cap: 1280000000000,
  last_updated: "2026-11-18T12:00:30.000Z",
};

const dogecoin: Cryptocurrency = {
  ...bitcoin,
  id: "dogecoin",
  symbol: "doge",
  name: "Dogecoin",
  market_cap_rank: 9,
};

const unavailable: DisplayError = { kind: "unavailable", message: "Unavailable" };

function renderSection(props: Partial<ComponentProps<typeof WatchlistSection>> = {}) {
  const handlers = { onRetry: jest.fn(), onRowPress: jest.fn() };
  render(
    <WatchlistSection
      coins={[]}
      currency="gbp"
      error={null}
      isLoading={false}
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

describe("WatchlistSection", () => {
  it("explains how to add coins when the watchlist is empty", () => {
    renderSection();
    expect(screen.getByText("Tap the star on a coin to follow it here.")).toBeOnTheScreen();
  });

  it("shows a spinner while the watchlist loads", () => {
    renderSection({ isLoading: true });
    expect(screen.getByLabelText("Loading your watchlist")).toBeOnTheScreen();
  });

  it("offers a retry when the watchlist couldn't load", () => {
    const { onRetry } = renderSection({ error: unavailable });

    expect(screen.getByText("Couldn't load your watchlist.")).toBeOnTheScreen();
    fireEvent.press(screen.getByRole("button", { name: "Try loading your watchlist again" }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("keeps showing watched coins when a refresh fails", () => {
    const { onRowPress } = renderSection({ coins: [bitcoin], error: unavailable });

    expect(screen.queryByText("Couldn't load your watchlist.")).toBeNull();
    fireEvent.press(screen.getByRole("button", { name: "View Bitcoin details" }));

    expect(onRowPress).toHaveBeenCalledWith("bitcoin");
  });

  it("numbers watched coins by their place in the watchlist", () => {
    renderSection({ coins: [bitcoin, dogecoin] });

    expect(screen.getByText("2")).toBeOnTheScreen();
    expect(screen.queryByText("9")).toBeNull();
  });
});
