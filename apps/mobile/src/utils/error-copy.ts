import type { DisplayError } from "@crypto-markets/api";

import { formatAge } from "@/utils/formatters";

// "45 s", "2 min": how long the server asked us to wait.
export function formatWait(seconds: number) {
  return seconds < 60 ? `${seconds} s` : `${Math.ceil(seconds / 60)} min`;
}

// Toast text for a refresh that failed while older data is still on screen.
// Short, because it sits in a small pill: what happened, then what the user
// is looking at or can do.
export function refreshErrorMessage(
  error: DisplayError,
  updatedAt: number | null,
  now = Date.now(),
) {
  if (error.retryAfterSeconds) {
    return `Couldn't refresh · try again in ${formatWait(error.retryAfterSeconds)}`;
  }

  const problem = error.kind === "offline" ? "Can't connect" : "Couldn't refresh";
  return updatedAt === null
    ? problem
    : `${problem} · prices updated ${formatAge(updatedAt, now)}`;
}

// Toast text for an add or remove that failed. The star has already flipped
// back, so the text only says what happened and, if useful, what to do.
export function watchlistErrorMessage(error: DisplayError) {
  // Already short and says what to do (remove a coin first).
  if (error.kind === "watchlist-full") return error.message;
  if (error.retryAfterSeconds) {
    return `Watchlist not updated · try again in ${formatWait(error.retryAfterSeconds)}`;
  }
  return error.kind === "offline"
    ? "Can't connect · watchlist not updated"
    : "Couldn't update your watchlist";
}

// Toast text for a preference that couldn't be saved. The choice still
// applies on this device; it just won't follow the user to the next launch.
export function preferencesErrorMessage(error: DisplayError) {
  return error.kind === "offline"
    ? "Can't connect · choice not saved"
    : "Couldn't save your choice";
}
