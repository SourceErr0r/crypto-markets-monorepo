import { describe, expect, it } from "vitest";

import { createBrowserTokenStore } from "./token-store";

// A Storage whose every call throws, like localStorage with storage blocked.
const blockedStorage = () => {
  throw new DOMException("The operation is insecure.", "SecurityError");
};

describe("createBrowserTokenStore", () => {
  it("keeps the token in localStorage across stores", async () => {
    localStorage.clear();
    await createBrowserTokenStore().set("wl_abc");

    // A new store (e.g. after a reload) reads the same token.
    const reloaded = createBrowserTokenStore();
    expect(await reloaded.get()).toBe("wl_abc");

    await reloaded.clear();
    expect(await reloaded.get()).toBeNull();
    expect(localStorage.getItem("watchlist.token")).toBeNull();
  });

  it("falls back to memory when storage is blocked", async () => {
    const store = createBrowserTokenStore(blockedStorage);
    expect(await store.get()).toBeNull();

    await store.set("wl_abc");
    expect(await store.get()).toBe("wl_abc");

    await store.clear();
    expect(await store.get()).toBeNull();
  });
});
