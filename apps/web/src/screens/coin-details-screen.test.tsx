import {
  proxyError,
  TEST_WATCHLIST_BASE_URL,
} from "@crypto-markets/api/testing";
import { screen } from "@testing-library/react";
import { http } from "msw";
import { describe, expect, it } from "vitest";

import { renderWithProviders } from "@/testing/render";
import { server } from "@/testing/server";

import { CoinDetailsScreen } from "./coin-details-screen";

describe("CoinDetailsScreen", () => {
  it("shows the coin's header and price", async () => {
    renderWithProviders(<CoinDetailsScreen id="bitcoin" />);

    expect(screen.getByText("Loading coin…")).toBeTruthy();
    const heading = await screen.findByRole("heading", { level: 1 });
    expect(heading.textContent).toBe("Bitcoin BTC");
    expect(screen.getByText("Rank #1")).toBeTruthy();
    expect(screen.getByText("£65,000.00")).toBeTruthy();
  });

  it("shows a not-found message with a way back, and no retry", async () => {
    // The mock proxy returns 404 for any id other than bitcoin.
    renderWithProviders(<CoinDetailsScreen id="not-a-coin" />);

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Back to top coins" }).getAttribute("href"),
    ).toBe("/");
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("stars and unstars the coin", async () => {
    const { user } = renderWithProviders(<CoinDetailsScreen id="bitcoin" />);

    await user.click(
      await screen.findByRole("button", { name: "Add Bitcoin to watchlist" }),
    );
    await user.click(
      await screen.findByRole("button", {
        name: "Remove Bitcoin from watchlist",
      }),
    );

    expect(
      await screen.findByRole("button", { name: "Add Bitcoin to watchlist" }),
    ).toBeTruthy();
  });

  it("says the watchlist wasn't updated when it couldn't load", async () => {
    server.use(
      http.get(`${TEST_WATCHLIST_BASE_URL}/v1/watchlist`, () =>
        proxyError(503, "upstream_error"),
      ),
    );
    const { user } = renderWithProviders(<CoinDetailsScreen id="bitcoin" />);

    const star = await screen.findByRole("button", {
      name: "Add Bitcoin to watchlist",
    });
    // Enabled once the load has failed: a click reports the problem at once.
    await expect.poll(() => (star as HTMLButtonElement).disabled).toBe(false);
    await user.click(star);

    expect(
      await screen.findByText("Couldn't update your watchlist"),
    ).toBeTruthy();
  });
});
