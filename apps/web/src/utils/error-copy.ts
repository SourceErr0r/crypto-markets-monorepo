import type { DisplayError } from "@crypto-markets/api";

// Notice text for an add or remove that failed. The star has already flipped
// back, so the text only says what happened and, if useful, what to do.
// Same wording as mobile (apps share logic, not UI, so it's a copy).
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

// "45 s", "2 min": how long the server asked us to wait.
function formatWait(seconds: number) {
  return seconds < 60 ? `${seconds} s` : `${Math.ceil(seconds / 60)} min`;
}
