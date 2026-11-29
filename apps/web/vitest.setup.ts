import { createWatchlistHandlers } from "@crypto-markets/api/testing";
import { cleanup } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach } from "vitest";

import { server } from "./src/testing/server";

// A request with no matching handler fails the test instead of going out to
// the real network.
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
// A fresh fake watchlist API per test (it keeps users and watchlists in
// memory), so one test's stars never show up in another.
beforeEach(() => {
  server.use(...createWatchlistHandlers());
});
afterEach(() => {
  // Vitest has no globals here, so Testing Library can't unmount by itself.
  cleanup();
  // Drop per-test overrides from server.use() so tests can't affect each other.
  server.resetHandlers();
  server.events.removeAllListeners();
});
afterAll(() => {
  server.close();
});
