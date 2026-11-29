import { describe, expect, it } from "vitest";

import {
  coinIdSchema,
  createUserResponseSchema,
  preferencesPatchSchema,
  preferencesSchema,
  watchlistSchema,
} from "./watchlist-schemas";

describe("coinIdSchema", () => {
  it.each(["bitcoin", "usd-coin", "0x", "wrapped-steth", "a.b_c"])("accepts %s", (id) => {
    expect(coinIdSchema.safeParse(id).success).toBe(true);
  });

  it.each(["", "Bitcoin", ".", "..", "-coin", "a/b", "a b", "a".repeat(101)])("rejects %j", (id) => {
    expect(coinIdSchema.safeParse(id).success).toBe(false);
  });
});

describe("preferencesPatchSchema", () => {
  it("accepts any subset of the preferences", () => {
    expect(preferencesPatchSchema.parse({ theme: "dark" })).toEqual({ theme: "dark" });
    expect(preferencesPatchSchema.parse({ currency: "usd", theme: "system" })).toEqual({
      currency: "usd",
      theme: "system",
    });
  });

  it("rejects an empty patch", () => {
    expect(preferencesPatchSchema.safeParse({}).success).toBe(false);
  });

  it("rejects unknown fields, so typos fail loudly", () => {
    expect(preferencesPatchSchema.safeParse({ curency: "usd" }).success).toBe(false);
  });

  it("rejects values outside the lists, including null", () => {
    expect(preferencesPatchSchema.safeParse({ currency: "btc" }).success).toBe(false);
    expect(preferencesPatchSchema.safeParse({ theme: "blue" }).success).toBe(false);
    expect(preferencesPatchSchema.safeParse({ theme: null }).success).toBe(false);
  });
});

describe("response schemas", () => {
  it("ignores fields the app doesn't know, so the API can add them", () => {
    const parsed = watchlistSchema.parse({
      items: [{ coinId: "bitcoin", addedAt: "2026-11-27T14:05:12.000Z", note: "new" }],
      total: 1,
    });
    expect(parsed).toEqual({
      items: [{ coinId: "bitcoin", addedAt: "2026-11-27T14:05:12.000Z" }],
    });
  });

  it("rejects a user response without a token", () => {
    const user = { id: "u1", createdAt: "2026-11-27T14:03:00.000Z", anonymous: true };
    expect(createUserResponseSchema.safeParse({ user }).success).toBe(false);
    expect(createUserResponseSchema.safeParse({ token: "", user }).success).toBe(false);
  });

  it("falls back to defaults for preference values this app doesn't know", () => {
    expect(preferencesSchema.parse({ currency: "jpy", theme: "sepia" })).toEqual({
      currency: "gbp",
      theme: "system",
    });
    expect(preferencesSchema.parse({})).toEqual({ currency: "gbp", theme: "system" });
  });
});
