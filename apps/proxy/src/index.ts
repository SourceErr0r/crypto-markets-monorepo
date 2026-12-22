import { readCache, writeCache } from "./cache";
import { isAllowedOrigin } from "./cors";
import { dataResponse, errorResponse, withCors } from "./http";
import { matchRoute } from "./routes";
import { trimToCurrency } from "./trim";
import { fetchUpstream } from "./upstream";

// Retry-After for clients over the per-IP limit. The binding doesn't say when
// its window resets, so wait the longest period it supports (10 or 60 s):
// always long enough, whatever wrangler.jsonc sets.
const RATE_LIMITED_RETRY_AFTER_SECONDS = 60;

async function handle(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (request.method !== "GET") {
    return errorResponse({ status: 405, code: "method_not_allowed", message: "Only GET is supported." });
  }

  // Per-IP limit, checked first so even rejected requests count. Many mobile
  // users can share one IP (carrier NAT), so the limit is set generously.
  const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
  const { success } = await env.RATE_LIMITER.limit({ key: ip });
  if (!success) {
    return errorResponse({
      status: 429,
      code: "rate_limited",
      message: "Too many requests. Please wait a moment and try again.",
      retryAfterSeconds: RATE_LIMITED_RETRY_AFTER_SECONDS,
    });
  }

  const match = matchRoute(new URL(request.url));
  if (!match.ok) return errorResponse(match.error);
  const { upstreamPath, ttlSeconds, currency } = match.route;

  // Coin detail is cached in every currency and trimmed on the way out.
  const shape = (body: string) => (currency ? trimToCurrency(body, currency) : body);

  const cached = await readCache(env.CACHE, upstreamPath);
  if (cached && cached.ageSeconds < ttlSeconds) {
    return dataResponse(shape(cached.body), { ageSeconds: cached.ageSeconds, cacheStatus: "HIT" });
  }

  const upstream = await fetchUpstream(upstreamPath, env.COINGECKO_API_KEY);
  if (upstream.ok) {
    // Written after the response is sent, so the client doesn't wait on KV.
    ctx.waitUntil(writeCache(env.CACHE, upstreamPath, upstream.body));
    return dataResponse(shape(upstream.body), { ageSeconds: 0, cacheStatus: "MISS" });
  }

  // Upstream failed: an old copy is better than an error (stale-if-error).
  // A 404 is a real answer, not a failure, so it isn't masked.
  if (cached && upstream.error.status !== 404) {
    return dataResponse(shape(cached.body), { ageSeconds: cached.ageSeconds, cacheStatus: "STALE" });
  }

  return errorResponse(upstream.error);
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    // Checked before the rate limit and the cache, so a page on another site
    // costs nothing. No CORS headers on the 403: the page can't read it.
    const origin = request.headers.get("Origin");
    if (origin !== null && !isAllowedOrigin(origin, env.ALLOWED_ORIGINS)) {
      const message = "This origin may not call the proxy.";
      return withCors(errorResponse({ status: 403, code: "origin_not_allowed", message }), null);
    }
    return withCors(await handle(request, env, ctx), origin);
  },
} satisfies ExportedHandler<Env>;
