import { z } from "zod";

import { CURRENCY_CODES } from "./currencies";

// Request rules for the watchlist API (docs/watchlist-api.md), shared by the
// Worker that enforces them and the apps that send requests. Imports zod only,
// so the Worker can use it without React (subpath export, see package.json).

// The API proxy's coin id rule (apps/proxy/src/routes.ts keeps a copy until
// the proxy depends on this package). Starts with a letter or digit, so "."
// and ".." can't be ids.
export const COIN_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,99}$/;

export const coinIdSchema = z.string().regex(COIN_ID_PATTERN, "invalid coin id");

export const WATCHLIST_MAX_ITEMS = 50;

export const THEMES = ["system", "light", "dark"] as const;
export const themeSchema = z.enum(THEMES);
export const currencySchema = z.enum(CURRENCY_CODES);

// PATCH body: any subset of the preferences, but not nothing. Strict, so a
// typo like "curency" fails instead of being silently dropped.
export const preferencesPatchSchema = z
  .strictObject({ currency: currencySchema.optional(), theme: themeSchema.optional() })
  .refine((patch) => Object.keys(patch).length > 0, "include at least one preference");

export type PreferencesPatch = z.infer<typeof preferencesPatchSchema>;
export type Theme = z.infer<typeof themeSchema>;

// Response schemas. Unknown fields are stripped, so the API can add fields
// without breaking older apps (docs/watchlist-api.md, Conventions).

export const userSchema = z.object({
  id: z.string().min(1),
  createdAt: z.string(),
  anonymous: z.boolean(),
});

export const createUserResponseSchema = z.object({
  token: z.string().min(1),
  user: userSchema,
});

export const watchlistSchema = z.object({
  items: z.array(z.object({ coinId: z.string().min(1), addedAt: z.string() })),
});

// The defaults the API applies to preferences never saved.
export const DEFAULT_PREFERENCES = { currency: "gbp", theme: "system" } as const;

// A value this app doesn't know (say a theme added in a later version) falls
// back to the default instead of failing the whole response.
export const preferencesSchema = z.object({
  currency: currencySchema.catch(DEFAULT_PREFERENCES.currency),
  theme: themeSchema.catch(DEFAULT_PREFERENCES.theme),
});

export type User = z.infer<typeof userSchema>;
export type Watchlist = z.infer<typeof watchlistSchema>;
export type Preferences = z.infer<typeof preferencesSchema>;
