# Decisions and trade-offs

## Scope

The brief was a small app: top 10 coins by market cap with a detail view, search by name or symbol, loading and error handling, mobile-friendly, calling CoinGecko directly. It was built in roughly six hours over the course of the week.

This document records the decisions in that take-home baseline. The project is now being extended. [api-audit.md](api-audit.md) reviews the baseline and sets out the planned fixes.

## Decisions

### Expo Router with a thin `app/` directory

Files in `src/app/` only re-export a screen from `src/screens/`. Routing stays declarative, and screens, components and hooks are not mixed into route files (Expo Router treats every file under `app/` as a route). The cost is one extra file per route.

Search is a modal presentation and the detail view is a normal stack push. Selecting a search result uses `router.replace`, which replaces the search modal with the details screen on the main stack, allowing the user to return to the dashboard.

### API proxy

The take-home brief asked for direct CoinGecko calls with no backend, so the key lived in an `EXPO_PUBLIC_` variable. Expo inlines those into the bundle, which made the key public. That was acceptable for a local demo, not for a release.

The app now talks only to a Cloudflare Worker (`apps/proxy`), which holds the key as a Worker secret (`.dev.vars` locally) and calls CoinGecko on the app's behalf. The app has no key and sends no credentials.

**Allow-list, not pass-through.** The proxy rebuilds each request rather than forwarding it. Only four routes exist: markets, coin detail, price history and search. Each parameter is checked against a fixed set (currencies, `per_page`, page range, chart ranges of 1, 7, 30, 90 or 365 days, search length 2–50), and the proxy sets the rest itself, such as sort order and coin detail flags. Anything else gets a 404 or 400 without reaching CoinGecko. CoinGecko's own paths that sit where a coin id would (`/coins/list`, `/coins/categories`) are reserved, so they can't be reached as coin ids.

**Markets for a list of coins.** The watchlist fetches its prices with `/coins/markets?ids=…`. Every id must match the coin id rule. The proxy removes duplicates, sorts the list, caps it at 50 (the watchlist cap) and always asks for one page of 50, so `page` and `per_page` are ignored. The same set of coins in any order then shares one cache entry. The cost is that each different watchlist is its own entry: more distinct watchlists mean more upstream calls, where the top 10 is one entry for everyone. At this scale that's fine. The alternatives are filtering the shared top-250 pages on the device (coins outside the top 250 go missing) or splitting a request into per-coin cached lookups (more upstream calls and more code).

**Caching is a budget decision.** CoinGecko's Demo plan allows 10,000 calls a month, about 14 an hour, so the monthly cap is the real limit. A cache entry refreshed every T minutes costs at most 43,200 / T calls a month however many people use the app, so each route's cache lifetime is chosen with that in mind: markets 15 minutes, coin detail 10, search an hour, charts from 5 minutes (1 day, 5-minute points) to 6 hours (1 year, daily points). Because the request is rebuilt in a fixed form, equivalent requests (`GBP` and `gbp`, extra or reordered params) share one cache entry.

Responses are cached in Workers KV. The Cache API is the usual choice, but it only stores responses on a custom domain, not on a `*.workers.dev` address. KV is eventually consistent and two simultaneous misses both go upstream; at this traffic level that's acceptable, and Durable Objects would be the fix if it weren't. Entries are kept for 24 hours but are only fresh for their route's lifetime, so when CoinGecko fails the proxy serves the last good copy (marked `X-Cache: STALE`) instead of an error. Every response carries an `Age` header so the app can show how old the data is.

**One response per coin, trimmed per currency.** Coin detail comes back with market data in every currency CoinGecko supports, about 60, when the screen shows one. The proxy caches the full response once per coin and returns only the requested currency, so one upstream call serves every currency and the payload drops from about 31 KB to 6 KB.

**Rate limiting.** Each IP gets 60 requests a minute (Workers Rate Limiting binding), with a 429 and `Retry-After` beyond that. The limit is generous because many mobile users can share one IP behind carrier NAT. Counts are kept per Cloudflare location and are approximate, which is fine for abuse control but not for billing.

**Errors.** Every error has one shape, `{ "error": { "code", "message" } }`, with a stable `code` for clients. CoinGecko's statuses are never passed through: a 401 means the proxy's key is wrong, which no client can fix, so it becomes a 502 and is logged. CoinGecko's own 429 becomes a 503 with `Retry-After`, because a 429 would wrongly tell the client that *it* sent too many requests. Upstream calls time out after 10 seconds, and a body that isn't JSON is never cached or served.

**What it protects against, and what it doesn't.**

- It does keep the key secret, limit what can be requested to four read-only endpoints with bounded params, cap how hard one IP can call it, and stop repeat traffic from reaching CoinGecko.
- It doesn't stop anyone else from calling it. Any value the app could send to prove it's the real app would ship in the bundle and could be copied, just like the key. CORS only restricts browsers, and `Origin` headers can be faked outside one. The data is public, so the worst case is someone using the proxy as rate-limited access to the same four endpoints.
- It doesn't fully protect the monthly budget. Coin detail, charts and search have unbounded keys (any coin, any query), so a determined client spread across many IPs can still miss the cache. The next steps would be a global budget guard (stretch cache lifetimes or serve stale once spend passes a threshold), and short caching of 404s. CORS is now restricted to the web app (see [Deployment and releases](#deployment-and-releases)), which keeps other websites from using the proxy from their visitors' browsers but does nothing outside a browser. Real client verification would mean App Attest and Play Integrity on mobile and Turnstile on web, which is out of scope for public market data.

### Shared API client

The client, response schemas, error mapping and query hooks live in `packages/api` (`@crypto-markets/api`), so the mobile app and the planned web app use the same code to talk to the proxy.

**No platform code in the package.** The base URL differs per platform (the Android emulator reaches the host at `10.0.2.2`, and a web app reads its own env var), so the package exports `createApiClient(baseUrl)` and each app creates its client. Hooks get the client from an `ApiClientProvider`, the same pattern as TanStack Query's `QueryClientProvider`. Tests inject a stub client or a mock server the same way. A module-level `configureApi()` would be less code, but it is hidden global state that every test would have to reset.

**Every response is validated with zod.** The original take-home used hand-written parsers to avoid a dependency for four endpoints. With a second app consuming the same types, keeping types and runtime checks in sync by hand stopped being worth it: the types are now inferred from the schemas, so they can't drift. The request helper parses against a schema, so there is no unchecked cast anywhere. The rules per field are explicit:

- Identity fields (`id`, `name`, `symbol`) are required. Without them the response is rejected as invalid.
- Display fields fall back: a missing or non-numeric price becomes `null` and the UI shows "unavailable", so one bad field doesn't hide the whole screen. Obscure coins from search often have gaps, so this is normal rather than an error.
- Unknown fields are stripped, and a price series with any invalid point is rejected rather than drawn wrongly.

**Errors carry a kind.** `ApiError` is one of `network` (no response), `timeout` (no complete response within 10 seconds), `http` (the proxy returned an error status) or `invalid-response` (a 2xx body that wasn't JSON or didn't match the schema). Messages are mapped to user-safe copy by status; the proxy's `code` is kept for debugging. The copy never names the upstream provider or mentions keys, and anything that isn't an `ApiError` is shown as a generic message, so raw messages never reach the UI.

**Screens get a display error, not an `ApiError`.** Hooks return `{ kind, message, retryAfterSeconds }`, where the kind is in the UI's terms (`offline`, `timeout`, `rate-limited`, `not-found`, `unavailable`, `unknown`) rather than HTTP's. Screens pick copy such as "Can't connect" or "try again in 1 min" without knowing status codes, and the web app will get the same model. Hooks also return when the last failure happened, so a screen can react once to each failure even when the message repeats.

**A failed refresh never hides data.** If there is nothing on screen, the error fills it, with a retry button. If data is already showing, it stays, and a short toast says the refresh failed and how old the prices are ("Couldn't refresh · prices updated 12 min ago"). The toast is built with React Native's `Animated` rather than a library, and is announced to screen readers (VoiceOver through `announceForAccessibility`, Android and web through a live region).

**Requests time out after 10 seconds.** Without a limit, a hung connection kept a spinner running until the user left the screen. The limit covers the whole exchange, body included. It is combined with TanStack Query's own abort signal by hand rather than with `AbortSignal.any` and `AbortSignal.timeout`, which not every JavaScript engine the app runs on provides.

### Search uses CoinGecko's `/search` endpoint

The dashboard only holds the top 10 coins, so searching that list wouldn't let someone find anything else. Search therefore calls CoinGecko's `/search` endpoint, which matches on name and symbol across every listed coin. Matching and ranking are handled by CoinGecko, so I don't filter or re-order the results on the client.

Input is debounced by 400ms, and a query shorter than two characters never makes a request (the proxy rejects it too: one-letter queries match almost everything and each one is a separate, uncached upstream call). This keeps the number of calls down on a rate-limited API. Results are cached per search term by React Query, so repeating a recent search is instant. Selecting a result opens the same detail screen as the dashboard.

The trade-off is that search needs a network connection and spends API calls, whereas filtering a locally cached list would be instant and free. Search results can also include obscure tokens with very little data, so the response schemas and the detail screen treat missing fields as normal rather than as errors. The search screen has distinct states for loading, no results, and failure with a retry.

### TanStack Query for server state

React Query gives caching, request de-duplication, cancellation via `AbortSignal`, and retry without adding tens of lines of hand-written code.

**Retries are for transient failures only, with backoff.** The policy lives in `packages/api` (`shouldRetry`, `retryDelay`) so every app backs off the same way.

- Network errors, timeouts, 408 and 5xx are retried twice. The waits grow exponentially (about 1 second, then 2, capped at 8), with random jitter so clients that failed together don't all retry at the same moment.
- A 4xx won't change on a second attempt, a response that failed validation will fail the same way again, and a bug in our own code shouldn't be hidden behind a retry. Every retry also counts against the rate limit.
- When the server sends `Retry-After` (the proxy's own 429, or a 503 when CoinGecko is rate-limiting it), that overrides the rules above. A wait of up to 10 seconds is waited out once, silently. A longer one, such as the proxy's 60-second per-IP limit, is shown straight away as "try again in 1 min" rather than leaving a spinner running for a minute.

**Each query sets its own `staleTime`.** The proxy's cache lifetime is a budget decision: it caps calls to CoinGecko however many people use the app. The client's `staleTime` is a UX decision about when to check again. A refetch inside the proxy's cache lifetime is served from the proxy's cache and never reaches CoinGecko, so the client can afford to be fresher than the proxy:

| Query | Client `staleTime` | Proxy cache |
|---|---|---|
| Top 10 markets | 2 min | 15 min |
| All markets (per page) | 2 min | 15 min |
| Coin detail | 5 min | 10 min |
| Search | 1 hour | 1 hour |
| Price chart (1D / 7D, 30D) | 5 min / 30 min | 5 min / 1 hour |

Reading the proxy's `Cache-Control` header to set `staleTime` would remove the duplication, but the fixed values are easier to reason about and test with four endpoints.

**Devices revalidate with the proxy instead of caching on their own.** The proxy sends `Cache-Control: no-cache`, so the platform HTTP cache (`NSURLCache` on iOS, OkHttp on Android, the browser cache on web) must ask the proxy before reusing a response. An earlier `max-age` equal to the proxy's remaining cache lifetime let the device answer refreshes itself: pull-to-refresh did nothing and failures never reached the app. Revalidating costs one Worker request answered from KV, not a CoinGecko call. That leaves two caches with clear owners: the proxy's protects the upstream budget, and the query cache decides what the user sees.

**"Updated 12 min ago" comes from CoinGecko's `last_updated`, not the fetch time.** The time a response arrived says nothing about how old the prices are once caches sit in between. CoinGecko's own timestamp passes through every layer unchanged, so the dashboard shows the age of the newest `last_updated` among its coins. A relative age suits a list that only gets new prices every 15 minutes: after a pull-to-refresh that brings nothing new, "12 min ago" is still true, where a clock time would look like the refresh had failed.

### All markets: offset pages, deduplicated and capped

The dashboard stays a fixed top 10 (the core requirement). A separate "All markets" screen, linked from "See all", scrolls through the top 500 with `useInfiniteQuery`: pages of 100, loaded as the user nears the end of the list.

**Offset pages, because that's what CoinGecko offers.** `/coins/markets` takes `page` and `per_page`, and the ranking can change between two page fetches. A coin that drops a place after page 1 has loaded shows up again at the top of page 2. A coin that climbs across the boundary is skipped. The hook removes duplicates by `id` and keeps the first, higher-ranked appearance. A skipped coin is accepted: the next refresh brings it back, and search finds any coin directly. Cursor pagination (for example "coins below market cap X") would avoid both problems, and is what I'd use in an API I owned.

**Page size and cap are budget decisions.** Each page is its own proxy cache entry per currency, so the worst case is 5 pages × 3 currencies upstream calls per 15 minutes, and only for pages someone actually scrolls to. 100 per page shows the first screen sooner than 250 for a little more of that budget. The cap at five pages stops a long scroll from spending calls on coins few people look for. The end of the list says so and points to search.

**States.** A failed first load fills the screen, and a failed refresh shows the toast, as on the dashboard. A failed next page shows only at the end of the list, with a retry button, and the pages already loaded stay. While that error is showing, scrolling doesn't request the page again; only the button does, so a rate-limited user doesn't keep spending their limit. Pull-to-refresh refetches every loaded page in order, which keeps the list and scroll position in place. Each refetched page is normally a cache hit at the proxy.

Price-history uses `keepPreviousData`, so switching between 1D, 7D and 30D keeps the old chart visible with a status line in order to preserve the screen layout.

### Currencies are a fixed list of three

While not part of the requirements, upon inspecting the CoinGecko API docs I noticed that it accepted a currency param, and decided to add a basic toggle to showcase this. I've included three currencies, GBP, USD and EUR, defined in `src/constants/currencies.ts`.

For a full implementation, I'd look to use the CoinGecko API to retrieve a full list of supported currencies, and add it to a context accessible throughout the app rather than simply passing it through route params for added flexibility.

### Light and dark themes (mobile)

The app started dark-only. It now follows the system setting, and a sun/moon button on the dashboard overrides it.

**Two palettes, styles built per render.** `src/constants/theme.ts` holds a light and a dark palette with the same keys, and `useThemeColors()` returns the one for the current scheme. A `StyleSheet.create` at module level runs once and can never change, so each component builds its styles from the palette as it renders; React Compiler memoises that. Light mode uses a darker accent and darker green and red for price changes: the dark theme's teal and rose fall well below 4.5:1 on white. Every text colour passes WCAG AA on each background, and text on the accent uses its own `onAccent` colour.

**The override goes through `Appearance.setColorScheme`.** It changes the theme for the whole app, native elements included (alerts, keyboard, iOS header buttons), and `useColorScheme` returns the choice from then on, so components need no separate "chosen theme" state. The system setting is untouched.

**The choice is stored on the device, not in the API.** The watchlist API already has a `theme` preference, but reading it means waiting for the network at launch, so the app would open in one theme and switch. Instead the choice lives in SecureStore (the storage the app already had; it isn't secret) and is applied while the splash screen is still up. The splash itself stays dark in both modes. The trade-off is that the choice doesn't follow the user to another device, and the web app keeps following the system setting.

### Testing approach

Tests focus on logic and data hooks, covering request handling, error mapping, schemas and utils. On mobile, a few components with their own behaviour (the toast, the watchlist star and section) have React Native Testing Library tests; screens are checked by hand.

The shared API package is tested at two boundaries. Client tests run against [MSW](https://mswjs.io), which intercepts `fetch` and answers like the proxy, so the code under test is exactly what ships: real requests, real `Response` objects, real parsing. Hook tests inject a stub client and focus on hook behaviour (debounce, placeholder data, reuse of fresh data). A few integration tests run hooks through the real client and MSW to check the pieces fit. A request with no matching handler fails the test, so nothing reaches the network. The handlers and fixtures are exported from `@crypto-markets/api/testing` for other apps to reuse. The package uses Vitest because MSW runs in Node without the polyfills a React Native Jest environment needs; nothing in it depends on React Native.

The proxy is tested with Vitest inside the Workers runtime (`@cloudflare/vitest-plugin`), against local KV and rate-limit bindings, with CoinGecko replaced by a stub of `fetch`. The tests cover the allow-list, cache key normalisation, hits and refreshes, trimming, serving stale data on failure, error mapping and the per-IP limit. Jest stays in the mobile app because `jest-expo` is the supported setup there; the proxy needs the Workers runtime, which Jest can't provide.

The watchlist API is tested the same way, against a local D1 database. The Vitest config reads the migrations and the test setup applies them, so tests run on the real schema; a schema test checks the keys and cascading deletes. Route tests cover auth, validation, status codes, the cap and the rate limits. For the apps, `@crypto-markets/api/testing` also provides an in-memory fake of the watchlist API as MSW handlers, created fresh for each test, so client, hook and web screen tests run against a server that keeps state between requests.

The web app has screen tests: React Testing Library and user-event render the real screens inside the real providers, with MSW answering from the shared handlers in `@crypto-markets/api/testing`. They check what a user sees and does (the top 10, expanding a row, searching and closing search with Escape, a failed refresh over cached data, an error with retry, an unknown coin) and which requests are sent, for example that details are only fetched when a row is opened. Retries are turned off in tests so error states appear immediately.

### Monorepo layout

The project is a pnpm workspace: the Expo app lives in `apps/mobile`, the API proxy in `apps/proxy`, the watchlist API in `apps/api`, and `packages/api` holds the shared API layer (client, schemas, query hooks) and the Next.js web app in `apps/web` reuses it. Logic is shared, UI is not: the web app has its own interface (see [Web app](#web-app)).

Plain pnpm workspaces were chosen over Turborepo or Nx. With two or three packages, a task runner's caching and dependency graph don't save enough time to justify another tool to learn and configure; `pnpm -r` runs lint, typecheck and tests across every package. That would be revisited if CI times grow. Separate repositories were ruled out because shared types would then need publishing and versioning.

Expo configures Metro for monorepos automatically, so there is no custom `metro.config.js`. pnpm's default isolated install is kept rather than `nodeLinker: hoisted`, which keeps each package's dependencies explicit. Hoisting is the fallback if a native library fails to resolve.

### Web app

`apps/web` is a minimal Next.js app: the top 10, coin details, search and the watchlist. It reuses `@crypto-markets/api` (client, schemas, query hooks) and has its own UI. There is no price chart or All markets page yet.

**Client-rendered.** Pages render in the browser, and the browser calls the proxy directly, the same way the mobile app does. That keeps the proxy's per-IP rate limit meaningful: every request carries the real user's IP. Server rendering would send every request from the web server's IP, so the proxy would have to trust a forwarded IP header, which anyone can set unless the proxy only accepts it from the web server. Server rendering would win for SEO or first paint on slow devices; neither matters much for live prices that refetch anyway. The base URL comes from `NEXT_PUBLIC_API_BASE_URL`, which is public by design because the proxy holds the key.

**Built for the browser, not ported from mobile.** On mobile each coin and the search are separate screens. On the web, rows expand in place and fetch details only when opened, and search opens inline with its results replacing the top 10. `/coins/[id]` still exists as a shareable page, linked from the expanded row. The currency is fixed to GBP. The web app has its own small `Intl` formatters, because browsers support compact notation natively. It leaves out the coin description, which would need the HTML sanitiser the mobile app uses.

**Hosting: Cloudflare Workers via OpenNext.** This keeps it on the same platform and account as the proxy, with clean `/coins/[id]` URLs, and Workers Builds now provides per-branch preview URLs. Vercel would avoid the OpenNext adapter, and is the fallback if the adapter causes trouble. For a client-rendered app that risk is low. It is deployed from CI, with a preview for each pull request (see [Deployment and releases](#deployment-and-releases)).

### Watchlist API

The apps' own backend: a watchlist of favourite coins and saved preferences (currency, theme), used by the mobile and web apps. It runs locally and is deployed from CI. The full contract is in [watchlist-api.md](watchlist-api.md).

**A separate Worker, not part of the proxy.** The watchlist API lives in its own `apps/api` Worker with a D1 database. The proxy is a stateless cache in front of a third-party API, protecting a monthly call budget. The watchlist API owns user data and needs auth. Keeping them apart means a bug in one can't expose the other, each gets rate limits that suit it (per IP for the proxy, per user for the API), and the proxy stays free of user state. One Worker with two sets of routes would mean one deployment and one CORS setup, and would be the better choice for a throwaway demo. The API stores coin ids only; the apps fetch prices for them through the proxy, so CoinGecko is called from one place.

**Anonymous users first, accounts later.** The apps work without sign-up: the first watchlist request creates an anonymous user and receives a random bearer token, of which the database stores only a hash. Signing in, when it is built, will attach an identity to the existing user rather than create a new one, so moving from anonymous to signed-in keeps the watchlist without copying or merging anything. Starting with a hosted auth service such as Supabase Auth would give real accounts straight away, but adds an external dependency and a sign-up step before cross-device sync is needed. An auth library on D1 (Better Auth) would keep everything on Cloudflare, at the cost of more code to own.

**Per-coin, idempotent writes.** Coins are added with `PUT /v1/watchlist/{coinId}` and removed with `DELETE`, and both return 204 whether or not anything changed. Two devices editing at once can't overwrite each other's changes, as they could if the whole list were replaced, and a timed-out write can be retried safely.

**The 50-coin cap is checked and applied in one statement.** Adding a coin is a single `INSERT … SELECT … WHERE (count) < 50 ON CONFLICT DO NOTHING`. If nothing was inserted, a second query checks whether the coin was already there (204) or the list is full (409 `watchlist_full`). Counting first and inserting second would let two devices adding at the same moment both see 49 and both insert. A transaction would also work, but D1 runs each statement atomically and one statement is simpler.

**One set of validation rules for clients and server.** The request schemas (coin id pattern, cap, currencies, themes, the preferences patch) live in `@crypto-markets/api/watchlist-schemas`, a subpath that imports only zod. The Worker can't bundle the package's main entry, which imports React. The proxy keeps a commented copy of the coin id pattern rather than depending on the package.

**Tokens are stored by the platform, behind one interface.** The client takes an async `TokenStore`: SecureStore (Keychain / Keystore) on mobile, `localStorage` on web, with an in-memory fallback when storage is blocked. A token in `localStorage` can be read by any script on the page, so a cross-site scripting bug would leak it. An `HttpOnly` cookie would hide it from scripts, but would bring back CSRF and need the API on the web app's domain. For an anonymous watchlist that trade is acceptable; it is revisited with sign-in. The user is created on the first request that needs one, and concurrent requests share that one sign-up. A 401 means the user is gone (deleted from another device), so the client drops the token, creates a new user and retries once.

**The watchlist never blocks market data.** The watchlist API is a second backend, and either can fail on its own. Market data doesn't wait for it: the dashboard renders the top 10 in the default currency straight away, switches to the saved currency when preferences arrive, and a currency chosen in this session wins over a late response. If the watchlist API is down, prices still load, and the watchlist section shows its own error. Watchlist errors appear in their own slot (a toast on mobile, an inline notice on web), separate from market data refresh errors, so one can't hide the other.

**Optimistic writes, scoped per coin.** Tapping the star updates the list immediately and the request follows. Mutations for the same coin run in order (TanStack Query's `scope`), so a quick add-remove-add can't arrive at the server out of order. Mutations for different coins run in parallel. A failed write rolls back only its own coin, not a snapshot of the whole list, so it can't undo another coin's change that succeeded meanwhile. The list is refetched once the last pending write settles. The server's cap is the only cap check: a 51st add is rolled back with a "watchlist full" message.

### Continuous integration

A single GitHub Actions workflow runs on every pull request and on pushes to `main`. It installs with a frozen lockfile, then runs `pnpm lint`, `pnpm typecheck` and `pnpm test` across every workspace package: the same commands used locally. Node is pinned in `.nvmrc` and pnpm in the root `package.json` `packageManager` field, so local and CI toolchains match.

It is one job rather than one per check. Installing dependencies is most of the run time, so parallel jobs would mostly repeat it. Every package is checked on every run; running only the packages affected by a change (`pnpm --filter "...[origin/main]"` or a task runner) would be worth it once there are several apps and CI time grows. Actions are pinned to major version tags; pinning to commit SHAs with Dependabot updates is the stricter option. No secrets are needed: the proxy tests use a fake key and never call CoinGecko.

The last step builds the web app (`next build`), which catches build-only failures such as server/client component mistakes. Next's build cache (`.next/cache`) is not cached between runs. A cold build takes about 5 seconds and a warm one about 2.5, and restoring and saving the roughly 30 MB cache would take about as long as it saves.

### Deployment and releases

Three more workflows sit next to CI: one deploys the backend and web app, one uploads web previews for pull requests, and one builds the Android app for a version tag. Everything runs on GitHub's free runners and Cloudflare's free tier.

**Deploys follow CI on `main`.** The deploy workflow starts when CI finishes (`workflow_run`), runs only if CI passed on a push to `main`, and checks out the exact commit CI tested. It applies the watchlist API's D1 migrations first, so the schema is never older than the code that reads it. Then it deploys the watchlist API, the proxy and, once both are live, the web app. Deploys are queued, never cancelled halfway. Migrations must therefore stay backwards compatible with the code still running during a deploy. A manual trigger re-deploys a branch. Cloudflare's own Git integration (Workers Builds) could deploy each Worker from its folder. I kept deploys in GitHub Actions so the order, and the rule that CI must pass first, live in one file next to CI.

**Secrets are scoped by environment.** The production Cloudflare token sits in a `production` environment that only `main` can use, so a workflow on another branch can't deploy. Pull request previews use a `preview` environment with a separate token that can edit Workers scripts only, not the database or the cache. The Android signing key sits in a `release` environment limited to `v*` tags. The URLs of the deployed Workers are committed (`.env.production` in each app): they are public, and the apps inline them at build time anyway.

**Each pull request gets a web preview.** A pull request that touches the web app or the shared API package uploads a new version of the web Worker under a stable alias, `pr-<number>-crypto-markets-web…`, shown as "View deployment" on the pull request. Production keeps serving the deployed version. Previews call the production proxy and watchlist API, which is acceptable because the data is public and each preview gets its own anonymous users. A staging copy of both Workers would be the next step if previews needed to change the backend. The proxy and watchlist API have preview URLs turned off: each would be another public way into the CoinGecko budget and the production database. Pull requests from forks get no secrets, so they get no preview.

**CORS is restricted to the web app.** Both Workers read an `ALLOWED_ORIGINS` list (the production web URL and the preview pattern; `localhost` is always allowed for development). A request from any other origin gets a 403 before the rate limit, the cache or CoinGecko are touched, and allowed origins are echoed back with `Vary: Origin`. Dropping only the `Access-Control-Allow-Origin` header would stop other sites from reading responses, but a browser still sends a simple GET, so the proxy would still spend budget on it. Requests with no `Origin` header (the native app, scripts) pass, so CORS is not authentication: outside a browser the header can be faked, and the per-IP rate limit remains the real protection (see [API proxy](#api-proxy)).

**Android builds on a version tag, without EAS.** Pushing a tag such as `v1.1.0` builds a signed APK and attaches it to a GitHub Release. The build fails early if the tag doesn't match the version in `app.json`. `expo prebuild` generates the `android/` project, which is never committed (Continuous Native Generation), so `app.json` stays the single source of native configuration. Gradle signs the release with the upload key through the Android Gradle Plugin's injected signing properties, which overrides the generated debug signing without editing generated files. The job that builds runs a lot of third-party code next to the keystore, so its token is read-only; a separate job that runs no project code is the only one allowed to create the release. The APK is built for arm64 only, which covers every current phone and Apple-silicon emulator; the default four architectures would compile the native code four times. Gradle isn't cached: GitHub's caches are scoped to the ref that wrote them, so a cache saved by one tag can't be read by the next, and releases are rare. EAS Build would manage signing and caching, but its free quota is small and builds beyond it are paid. Committing `android/` would make signing simpler at the cost of native files drifting from `app.json`.

**iOS is outlined, not built.** The same tag would trigger a macOS job: `expo prebuild --platform ios`, install pods, import a distribution certificate into a temporary keychain and install a provisioning profile (both stored as secrets), `xcodebuild archive` and export an `.ipa`, then upload it to TestFlight with an App Store Connect API key. It isn't built because signing anything that installs on a real device needs a paid Apple Developer Program membership. An unsigned simulator build in CI would prove the project compiles, which the Android build already shows for the shared code.

## Known gaps and what I'd do next

- Screen tests on mobile with React Native Testing Library.
- Add the global budget guard described under [API proxy](#api-proxy).
- Build and distribute iOS (see [Deployment and releases](#deployment-and-releases)), and publish the Android app to the Play Store.
- Share the selected currency through context rather than route params. It is now saved in preferences, but the dashboard still passes it to other screens as a param. The web app is fixed to GBP.
- Accounts, so a watchlist can sync between mobile and web; until then each app has its own anonymous user.
- A well-formed but unknown watchlist token costs one database read and isn't rate-limited, because authenticated routes are limited per user, not per IP. A per-IP backstop on those routes would close this.
- The apps' generic error copy still mentions market data when a watchlist request fails with an unexpected error.
- Fold the detail screen's inline `LoadState` into the shared `StateMessage` (they are visually different, so left separate for now).
- Pull-to-refresh exists on the dashboard and All markets only; the detail screen refreshes on retry after an error.
- Queries refetch when the app returns to the foreground (`focusManager` is wired to `AppState`), but not on reconnect: `onlineManager` still needs wiring on React Native. Once it is, offline queries pause rather than fail, and the toast will need to cover that case.
- The search screen hides its cached results when a search fails, and a failed price-chart refresh shows no message.
- The query cache currently lasts only for the session, so the app shows nothing on a cold start without a connection.
- Once the theme button has been used, there is no way back to following the system setting; a settings screen (with accounts) would add a "System" option. The theme choice isn't synced through the API's `theme` preference.

The API layer's gaps are reviewed in detail, with a prioritised fix plan, in [api-audit.md](api-audit.md).

## Dependencies

For this project I have attempted to keep the dependencies as light as possible, relying on core Expo or React Native components where available. Two major exceptions were made, the first being `react-native-gifted-charts`; I wanted to display the coin history as a chart, but Expo doesn't include a charting library.

The second is `@tanstack/react-query`. At first, I opted not to include this as I didn't believe the scope required it. Once I got into the implementation of the details screen the cache became far more complex and I decided that it did warrant the use of React Query to reduce this complexity.

Later, `zod` was added to the shared API package for response validation (see [Shared API client](#shared-api-client)), and `msw` for tests. The watchlist added `expo-secure-store` on mobile, to keep the API token in the Keychain or Keystore rather than in plain storage.

## AI assistance

Given the scope of this project, and the limited time to complete it, I opted to use Claude Code heavily for implementation. I first tailored the project rules `AGENTS.md`, which has been committed for visibility. These provide guidance and guardrails to Claude, alongside my instructions for each task.

Each feature was then built piece by piece, and before merging was reviewed by myself and another agent to catch any discrepancies or code smells.

UI decisions were scaffolded by myself and implemented with AI. A visual check was then done on both platforms and manual tweaks were done to achieve the desired results.
