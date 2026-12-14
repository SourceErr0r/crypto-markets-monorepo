// Which web pages may call this Worker from a browser. The same file is in
// apps/proxy and apps/api.
//
// CORS is a browser rule, not access control: anything outside a browser can
// send any Origin, or none. Requests without an Origin (the native apps, curl)
// are allowed. Requests from other origins are refused before doing any work,
// because a browser sends a simple GET anyway and only hides the response, so
// the work (and the CoinGecko budget) would still be spent.

// Local development: Next dev, Expo web and `opennext preview`, on any port.
const LOCALHOST = /^http:\/\/localhost(:\d+)?$/;

// An allowed origin is exact, or has one "*" standing for a single hostname
// label (letters, digits and hyphens, never a dot).
function matches(origin: string, allowed: string): boolean {
  if (!allowed.includes("*")) return origin === allowed;
  const [prefix, suffix] = allowed.split("*");
  if (!origin.startsWith(prefix) || !origin.endsWith(suffix)) return false;
  const label = origin.slice(prefix.length, origin.length - suffix.length);
  return /^[a-z0-9-]+$/.test(label);
}

export function isAllowedOrigin(origin: string, allowedOrigins: readonly string[]): boolean {
  return LOCALHOST.test(origin) || allowedOrigins.some((allowed) => matches(origin, allowed));
}
