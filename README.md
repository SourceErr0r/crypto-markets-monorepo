# Crypto Markets

[![CI](https://github.com/SourceErr0r/crypto-markets-monorepo/actions/workflows/ci.yml/badge.svg)](https://github.com/SourceErr0r/crypto-markets-monorepo/actions/workflows/ci.yml)

An Expo and React Native app that displays cryptocurrency market data from CoinGecko: the top 10 coins by market cap, searchable by name or symbol, with a detail view and price history chart for each coin. A minimal Next.js web app (`apps/web`) shows the same data in a browser, reusing the app's API layer but not its UI.

This project started as a small technical assessment, which I've since chosen to expand into a fuller product covering the API layer, security, CI/CD, and mobile plus web. The original submission is tagged `take-home-submission`.

**Live:** the web app is at https://crypto-markets-web.sourceerror.workers.dev, and Android APKs are on the [Releases](https://github.com/SourceErr0r/crypto-markets-monorepo/releases) page.

Design decisions and an audit of the API layer, with the plan for what comes next, are in [docs/](docs/).

## Prerequisites

- A current Node.js LTS release.
- pnpm 9 or later. Enable it with `corepack enable`, or install it with `npm install -g pnpm`.
- Xcode with an iOS Simulator, or Android Studio with an Android emulator.
- Optional: a free [CoinGecko Demo API key](https://www.coingecko.com/en/api/pricing). See [API proxy and key](#api-proxy-and-key).

## Build and run

The app gets market data from a small API proxy (`apps/proxy`) and keeps the user's watchlist and preferences in the watchlist API (`apps/api`). Both are Cloudflare Workers that run locally. Start them first, then the app, in three terminals from the repository root:

```bash
pnpm install
pnpm proxy     # terminal 1: API proxy on http://localhost:8787
pnpm api       # terminal 2: watchlist API on http://localhost:8788
pnpm start     # terminal 3: Expo development server
```

`pnpm api` applies the local database migrations first, and may ask you to confirm the first time. Without it the app still shows market data; only the watchlist and saved currency are unavailable.

With the Expo development server running, press `i` to open the iOS Simulator or `a` to open an Android emulator. Both can run side by side: the app reaches the local servers at `localhost` on iOS and web, and at `10.0.2.2` (the emulator's address for your machine) on Android. `pnpm web` also starts the Expo app's web version.

**Next.js web app:** with the proxy running, `pnpm web:next` starts it on http://localhost:3000. It calls the proxy at `localhost:8787` by default; to use another proxy, set `NEXT_PUBLIC_API_BASE_URL` in `apps/web/.env.local` (copy it from `apps/web/.env.example`).

**Watchlist API:** the apps' own backend (`apps/api`, a Cloudflare Worker with a local D1 database). Each app creates an anonymous user on first use: mobile keeps its token in SecureStore, the Next.js app in `localStorage`. Until accounts exist, the two apps have separate watchlists. The contract is in [docs/watchlist-api.md](docs/watchlist-api.md).

All of these run without any configuration. Add an API key if you want higher rate limits.

**Physical device:** start the servers with `pnpm proxy --ip 0.0.0.0` and `pnpm api --ip 0.0.0.0`, then set `EXPO_PUBLIC_API_BASE_URL=http://<your-LAN-IP>:8787` and `EXPO_PUBLIC_WATCHLIST_API_URL=http://<your-LAN-IP>:8788` in `apps/mobile/.env.local` (copy it from `apps/mobile/.env.example`). Restart the Expo server after changing them.

## API proxy and key

The app never talks to CoinGecko directly. It calls the proxy, which holds the CoinGecko key, allows only the four endpoints the app uses, caches responses and rate-limits each IP. The design and its limits are in [docs/DECISIONS.md](docs/DECISIONS.md#api-proxy).

- **Without a key** the proxy uses CoinGecko's keyless public tier, which has a lower, shared rate limit. If you hit it, the app shows a "busy" message. Wait a minute and retry.
- **With a Demo key** the proxy sends it with every request. Only Demo keys are supported.

To add a key, create the proxy's local secrets file from the example and add your key:

```bash
cp apps/proxy/.dev.vars.example apps/proxy/.dev.vars
```

```env
COINGECKO_API_KEY=your_coin_gecko_demo_key
```

`.dev.vars` is excluded from version control. Restart the proxy after changing it. A deployed Worker reads the key from a secret (`wrangler secret put COINGECKO_API_KEY`) instead.

## Data fetching and caching

The client and data hooks live in the shared package `packages/api` (`@crypto-markets/api`). Server data is fetched with [TanStack Query](https://tanstack.com/query), which caches responses per query key, de-duplicates in-flight requests, cancels abandoned ones and handles retries. Each query sets how long its data stays fresh, from two minutes for prices to an hour for search results. The proxy adds a second, shared cache, so many users are served by one upstream call. Every response is validated with [zod](https://zod.dev) schemas in `packages/api/src/schemas.ts`.

## Project structure

The repository is a [pnpm workspace](https://pnpm.io/workspaces):

```text
apps/
  mobile/         Expo app (iOS, Android, web)
    src/
      app/          Expo Router routes (thin re-exports of screens)
      screens/      Screen-level components
      components/   Reusable UI components
      utils/        Formatting and chart helpers
      constants/    Currencies, locale and theme
  web/            Next.js web app (client-rendered), same src/ layout as mobile
  proxy/          API proxy (Cloudflare Worker): allow-list, caching, rate limiting
  api/            Watchlist API (Cloudflare Worker + D1): users, watchlist, preferences
packages/
  api/            Shared API layer: client, zod schemas, error mapping, TanStack Query
                  hooks, and MSW handlers for tests (@crypto-markets/api/testing)
```

## Useful commands

```bash
pnpm start        # Start Expo
pnpm ios          # Start Expo and open iOS Simulator
pnpm android      # Start Expo and open Android emulator
pnpm web          # Start the Expo app's web version
pnpm web:next     # Start the Next.js web app
pnpm proxy        # Start the API proxy locally
pnpm api          # Start the watchlist API locally
pnpm test         # Run tests in every workspace package
pnpm lint         # Lint every workspace package
pnpm typecheck    # Type-check every workspace package
```

All commands run from the repository root. CI runs `pnpm lint`, `pnpm typecheck` and `pnpm test` on every pull request and push to `main`, then builds the web app (see `.github/workflows/ci.yml`). To add a dependency to the app, run `npx expo install <package>` inside `apps/mobile`.

Tests cover the API layer, hooks and formatting utilities, plus screen tests for the web app and tests for a few mobile components. The proxy and watchlist API are tested with Vitest inside the Workers runtime, the watchlist API against a local D1 database. The shared API package runs on Vitest with [MSW](https://mswjs.io) standing in for the proxy; the web app's screen tests use Vitest, React Testing Library and the same MSW handlers; the mobile app uses Jest (`jest-expo`).

## Deployment

The proxy, watchlist API and web app run on Cloudflare Workers (free tier), deployed by GitHub Actions. Why it works this way is in [docs/DECISIONS.md](docs/DECISIONS.md#deployment-and-releases).

- **Production:** when CI passes on `main`, `.github/workflows/deploy.yml` applies the watchlist API's D1 migrations, deploys the watchlist API and the proxy, then the web app. It can also be run by hand from the Actions tab.
- **Previews:** each pull request that changes `apps/web` or `packages/api` gets a web preview at `https://pr-<number>-crypto-markets-web.sourceerror.workers.dev` (`.github/workflows/preview.yml`), linked as "View deployment" on the pull request. Previews use the production proxy and watchlist API.

The workflows need `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets in two GitHub environments: `production` (limited to `main`; token with Workers Scripts, KV and D1 edit) and `preview` (token with Workers Scripts edit only). The D1 database and KV namespace ids are committed in each Worker's `wrangler.jsonc`, and the deployed URLs in `apps/web/.env.production` and `apps/mobile/.env.production`. The proxy's CoinGecko key is a Worker secret, set once with `pnpm --filter proxy exec wrangler secret put COINGECKO_API_KEY`.

## Releasing the Android app

Pushing a `v*` tag builds a signed APK on GitHub Actions (no EAS) and attaches it to a GitHub Release (see `.github/workflows/release.yml`). The APK talks to the deployed proxy and watchlist API, whose URLs are in `apps/mobile/.env.production`.

1. In `apps/mobile/app.json`, set `expo.version` to the new version and increase `expo.android.versionCode` by one.
2. Merge that change to `main`, then tag it: `git tag v1.1.0 && git push origin v1.1.0`. The workflow fails early if the tag doesn't match `expo.version`.

Signing uses the upload keystore stored in the `release` environment: secrets `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD`, and variable `ANDROID_KEY_ALIAS`.
