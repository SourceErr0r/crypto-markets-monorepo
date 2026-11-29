import { StarIcon } from "@/components/icons";

type WatchlistButtonProps = {
  coinName: string;
  isWatched: boolean;
  // While the watchlist first loads, we don't know which way a click would go.
  disabled?: boolean;
  onClick: () => void;
};

// A star that adds or removes a coin. Presentational: the screen owns the
// watchlist state and shows any error.
export function WatchlistButton({
  coinName,
  isWatched,
  disabled = false,
  onClick,
}: WatchlistButtonProps) {
  // The label says what a click will do, which reads better than a fixed
  // label plus aria-pressed.
  const label = isWatched
    ? `Remove ${coinName} from watchlist`
    : `Add ${coinName} to watchlist`;

  return (
    <button
      type="button"
      className={isWatched ? "icon-button watched" : "icon-button"}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      <StarIcon filled={isWatched} />
    </button>
  );
}
