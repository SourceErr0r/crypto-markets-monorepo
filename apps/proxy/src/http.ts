// Response helpers shared by the handler. index.ts adds the CORS headers to
// every response, success or error, with withCors.

// Lets an allowed page read the response (origin from src/cors.ts; null when
// the request had no Origin). The answer depends on Origin, so say so with
// Vary: a cached copy for one origin must not be reused for another.
// Expose-Headers lets browser clients read headers that aren't CORS-safelisted.
export function withCors(response: Response, origin: string | null): Response {
  response.headers.append("Vary", "Origin");
  if (origin !== null) {
    response.headers.set("Access-Control-Allow-Origin", origin);
    response.headers.set("Access-Control-Expose-Headers", "Age, Retry-After, X-Cache");
  }
  return response;
}

export type ErrorCode =
  | "invalid_param"
  | "origin_not_allowed" // a web page on another site
  | "not_found"
  | "method_not_allowed"
  | "rate_limited" // this client sent too many requests
  | "upstream_busy" // CoinGecko rate-limited the proxy
  | "upstream_unavailable"; // CoinGecko failed or returned something unusable

export type ApiError = {
  status: number;
  code: ErrorCode;
  message: string;
  retryAfterSeconds?: number;
};

// Error body format: { "error": { "code": "...", "message": "..." } }.
// `code` is stable for clients to branch on; `message` is for humans.
export function errorResponse({ status, code, message, retryAfterSeconds }: ApiError): Response {
  const headers: Record<string, string> = {};
  if (retryAfterSeconds !== undefined) headers["Retry-After"] = String(retryAfterSeconds);
  return Response.json({ error: { code, message } }, { status, headers });
}

export type CacheStatus = "HIT" | "MISS" | "STALE";

export function dataResponse(
  body: string,
  { ageSeconds, cacheStatus }: { ageSeconds: number; cacheStatus: CacheStatus },
): Response {
  return new Response(body, {
    headers: {
      "Content-Type": "application/json",
      // Clients may store a copy but must ask us before reusing it. With
      // max-age, the device's HTTP cache answered refreshes itself, so
      // pull-to-refresh did nothing and failures never surfaced. Asking us is
      // cheap: we answer from KV without calling CoinGecko.
      "Cache-Control": "no-cache",
      // How old the data is, so the app can show "updated 4 min ago".
      Age: String(ageSeconds),
      // For debugging and tests: was this served from the cache?
      "X-Cache": cacheStatus,
    },
  });
}
