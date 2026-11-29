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
import { usePreferences, useUpdatePreferences } from "./use-preferences";

const preferencesUrl = `${TEST_WATCHLIST_BASE_URL}/v1/preferences`;

let watchlistClient: ReturnType<typeof createWatchlistClient>;

beforeEach(() => {
  server.use(...createWatchlistHandlers());
  watchlistClient = createWatchlistClient(TEST_WATCHLIST_BASE_URL, {
    tokenStore: createMemoryTokenStore(),
  });
});

function renderPreferences() {
  const { Wrapper } = createWatchlistWrapper(
    watchlistClient,
    createApiClient(TEST_BASE_URL),
  );
  return renderHook(
    () => ({ read: usePreferences(), write: useUpdatePreferences() }),
    { wrapper: Wrapper },
  );
}

describe("preferences", () => {
  it("is null until loaded, then has the defaults", async () => {
    const { result } = renderPreferences();

    expect(result.current.read.preferences).toBeNull();
    await waitFor(() =>
      expect(result.current.read.preferences).toEqual({
        currency: "gbp",
        theme: "system",
      }),
    );
  });

  it("shows a change at once and keeps the last of several", async () => {
    // Each PATCH is slow, so both are still pending when we check the screen.
    server.use(
      http.patch(preferencesUrl, async () => {
        await delay(30);
      }),
    );
    const { result } = renderPreferences();
    await waitFor(() => expect(result.current.read.preferences).not.toBeNull());

    act(() => result.current.write.update({ theme: "dark" }));
    act(() => result.current.write.update({ theme: "light", currency: "eur" }));

    await waitFor(() =>
      expect(result.current.read.preferences).toEqual({ currency: "eur", theme: "light" }),
    );
    expect(result.current.write.isPending).toBe(true);
    await waitFor(() => expect(result.current.write.isPending).toBe(false));
    expect(result.current.read.preferences).toEqual({ currency: "eur", theme: "light" });
    await expect(watchlistClient.getPreferences()).resolves.toEqual({
      currency: "eur",
      theme: "light",
    });
  });

  it("goes back to what the API kept when a change fails", async () => {
    server.use(http.patch(preferencesUrl, () => proxyError(400, "invalid_request")));
    const { result } = renderPreferences();
    await waitFor(() => expect(result.current.read.preferences).not.toBeNull());

    act(() => result.current.write.update({ theme: "dark" }));

    await waitFor(() => expect(result.current.write.error).not.toBeNull());
    await waitFor(() =>
      expect(result.current.read.preferences).toEqual({
        currency: "gbp",
        theme: "system",
      }),
    );
  });
});
