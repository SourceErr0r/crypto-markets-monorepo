import {
  coinDetailsFixture,
  proxyError,
  TEST_BASE_URL,
  TEST_WATCHLIST_BASE_URL,
} from "@crypto-markets/api/testing";
import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import { renderWithProviders } from "@/testing/render";
import { server } from "@/testing/server";

import { TopCoinsScreen } from "./top-coins-screen";

const marketsUrl = `${TEST_BASE_URL}/coins/markets`;
const watchlistUrl = `${TEST_WATCHLIST_BASE_URL}/v1/watchlist`;

// Waits for the top 10 from the markets fixture (Bitcoin, Ethereum).
async function findCoinList() {
  return screen.findByRole("list", { name: "Top 10 by market cap" });
}

function getWatchlistSection() {
  return screen.getByRole("region", { name: "Watchlist" });
}

describe("TopCoinsScreen", () => {
  it("shows the top coins once loaded", async () => {
    renderWithProviders(<TopCoinsScreen />);

    expect(screen.getByText("Loading prices…")).toBeTruthy();
    const list = await findCoinList();
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(within(list).getByText("Bitcoin")).toBeTruthy();
    expect(within(list).getByText("Ethereum")).toBeTruthy();
  });

  it("fetches a coin's details only when its row is expanded", async () => {
    // Record every path the app requests from the proxy (handlers stay as
    // they are). The watchlist API's requests aren't part of this.
    const requestedPaths: string[] = [];
    server.events.on("request:start", ({ request }) => {
      if (request.url.startsWith(TEST_BASE_URL)) {
        requestedPaths.push(new URL(request.url).pathname);
      }
    });
    const { user } = renderWithProviders(<TopCoinsScreen />);
    await findCoinList();
    expect(requestedPaths).toEqual(["/coins/markets"]);

    const row = screen.getByRole("button", { name: /Bitcoin/ });
    await user.click(row);

    expect(row.getAttribute("aria-expanded")).toBe("true");
    expect(
      await screen.findByRole("link", { name: "Open Bitcoin page" }),
    ).toBeTruthy();
    expect(requestedPaths).toEqual(["/coins/markets", "/coins/bitcoin"]);
  });

  it("replaces the top 10 with search results while searching", async () => {
    const { user } = renderWithProviders(<TopCoinsScreen />);
    await findCoinList();

    await user.click(screen.getByRole("button", { name: "Search coins" }));
    await user.type(
      screen.getByRole("searchbox", { name: "Search by name or symbol" }),
      "bit",
    );

    expect(
      await screen.findByRole("heading", { name: "Search results" }),
    ).toBeTruthy();
    // The search fixture has Bitcoin only; Ethereum came from the top 10.
    const results = await screen.findByRole("list");
    expect(within(results).getAllByRole("listitem")).toHaveLength(1);
    expect(within(results).getByText("Bitcoin")).toBeTruthy();
    expect(screen.queryByText("Ethereum")).toBeNull();
  });

  it("closes search on Escape, brings back the top 10 and returns focus", async () => {
    const { user } = renderWithProviders(<TopCoinsScreen />);
    await findCoinList();

    const searchButton = screen.getByRole("button", { name: "Search coins" });
    await user.click(searchButton);
    // The field takes focus when it opens, so typing goes straight into it.
    await user.keyboard("bit");
    await screen.findByRole("heading", { name: "Search results" });

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Top 10 by market cap" }),
    ).toBeTruthy();
    expect(screen.getByText("Ethereum")).toBeTruthy();
    expect(document.activeElement).toBe(searchButton);
  });

  it("keeps the list and shows a notice when a refresh fails", async () => {
    const { queryClient } = renderWithProviders(<TopCoinsScreen />);
    await findCoinList();

    server.use(http.get(marketsUrl, () => proxyError(503, "upstream_error")));
    // The web app has no refresh button: refetch as a background refresh would.
    await queryClient.refetchQueries();

    expect(await screen.findByText(/Couldn.t refresh/)).toBeTruthy();
    expect(screen.getByText("Bitcoin")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("shows an error with a working retry when there is no data", async () => {
    server.use(
      http.get(marketsUrl, () => proxyError(503, "upstream_error"), {
        once: true,
      }),
    );
    const { user } = renderWithProviders(<TopCoinsScreen />);

    expect(await screen.findByRole("alert")).toBeTruthy();
    // The one-off failure is used up, so the retry gets the fixture.
    await user.click(screen.getByRole("button", { name: "Try again" }));

    await findCoinList();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  describe("watchlist", () => {
    it("adds a starred coin to the watchlist section and removes it again", async () => {
      // The details fixture is Bitcoin only. Ethereum (#2 by market cap)
      // shows the watchlist numbering its own rows.
      server.use(
        http.get(`${TEST_BASE_URL}/coins/ethereum`, () =>
          HttpResponse.json({
            ...coinDetailsFixture("gbp"),
            id: "ethereum",
            name: "Ethereum",
            symbol: "eth",
          }),
        ),
      );
      const { user } = renderWithProviders(<TopCoinsScreen />);
      const topCoins = await findCoinList();
      expect(
        await within(getWatchlistSection()).findByText(
          "Star a coin to follow it here.",
        ),
      ).toBeTruthy();

      await user.click(within(topCoins).getByRole("button", { name: /Ethereum/ }));
      await user.click(
        await screen.findByRole("button", { name: "Add Ethereum to watchlist" }),
      );

      // Numbered by place in the watchlist, not by global rank (#2).
      const watched = await within(getWatchlistSection()).findByRole("list", {
        name: "Watchlist",
      });
      const rows = within(watched).getAllByRole("listitem");
      expect(rows).toHaveLength(1);
      expect(rows[0].textContent).toMatch(/^1.*Ethereum/);

      await user.click(
        screen.getByRole("button", { name: "Remove Ethereum from watchlist" }),
      );
      expect(
        await within(getWatchlistSection()).findByText(
          "Star a coin to follow it here.",
        ),
      ).toBeTruthy();
    });

    it("flips the star back and says why when an add fails", async () => {
      server.use(
        http.put(`${watchlistUrl}/:coinId`, () =>
          proxyError(409, "watchlist_full"),
        ),
      );
      const { user } = renderWithProviders(<TopCoinsScreen />);
      const topCoins = await findCoinList();

      await user.click(within(topCoins).getByRole("button", { name: /Bitcoin/ }));
      await user.click(
        await screen.findByRole("button", { name: "Add Bitcoin to watchlist" }),
      );

      expect(await screen.findByText(/watchlist is full/i)).toBeTruthy();
      expect(
        screen.getByRole("button", { name: "Add Bitcoin to watchlist" }),
      ).toBeTruthy();
      expect(
        within(getWatchlistSection()).getByText("Star a coin to follow it here."),
      ).toBeTruthy();
    });

    it("keeps the top 10 working when the watchlist can't load", async () => {
      server.use(
        http.get(watchlistUrl, () => proxyError(503, "upstream_error"), {
          once: true,
        }),
      );
      const { user } = renderWithProviders(<TopCoinsScreen />);

      const section = getWatchlistSection();
      expect(
        await within(section).findByText("Couldn't load your watchlist."),
      ).toBeTruthy();
      expect(within(await findCoinList()).getAllByRole("listitem")).toHaveLength(2);

      // The one-off failure is used up, so the retry gets the empty watchlist.
      await user.click(
        within(section).getByRole("button", {
          name: "Try loading your watchlist again",
        }),
      );
      expect(
        await within(section).findByText("Star a coin to follow it here."),
      ).toBeTruthy();
    });
  });
});
