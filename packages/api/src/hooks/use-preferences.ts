import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { toDisplayError } from "../errors";
import { retryDelay, shouldRetry } from "../retry";
import { useWatchlistClient } from "../watchlist-client-context";
import type { Preferences, PreferencesPatch } from "../watchlist-schemas";

const PREFERENCES_KEY = ["preferences"] as const;
const WRITE_KEY = ["preferences", "write"] as const;

// Changed rarely, and from this device far more often than from another.
const STALE_TIME_MS = 60 * 1000;

// The user's saved preferences. `preferences` is null until they load, so a
// screen can wait rather than flash the defaults and then switch.
export function usePreferences() {
  const client = useWatchlistClient();
  const { data, error, errorUpdatedAt, isPending, refetch } = useQuery({
    queryKey: PREFERENCES_KEY,
    queryFn: ({ signal }) => client.getPreferences(signal),
    staleTime: STALE_TIME_MS,
  });

  return {
    preferences: data ?? null,
    error: error ? toDisplayError(error) : null,
    errorUpdatedAt,
    isLoading: isPending,
    refresh: () => void refetch(),
  };
}

// Saves a change and shows it at once. Updates run one at a time in the order
// made, so the last choice is the one the API keeps.
export function useUpdatePreferences() {
  const client = useWatchlistClient();
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationKey: WRITE_KEY,
    scope: { id: "preferences" },
    mutationFn: (patch: PreferencesPatch) => client.updatePreferences(patch),
    // Setting a value twice gives the same result, so a retry is safe.
    retry: shouldRetry,
    retryDelay,
    onMutate: async (patch) => {
      await queryClient.cancelQueries({ queryKey: PREFERENCES_KEY });
      queryClient.setQueryData<Preferences>(
        PREFERENCES_KEY,
        (preferences) => preferences && { ...preferences, ...patch },
      );
    },
    onSettled: (saved, error) => {
      // Later updates are already shown optimistically; let the last one
      // settle the state.
      if (queryClient.isMutating({ mutationKey: WRITE_KEY }) !== 1) return;
      // The API returns the full preferences after the update. After a
      // failure, fetch what it actually kept.
      if (saved && !error) {
        queryClient.setQueryData(PREFERENCES_KEY, saved);
      } else {
        void queryClient.invalidateQueries({ queryKey: PREFERENCES_KEY });
      }
    },
  });

  return {
    update: (patch: PreferencesPatch) => mutation.mutate(patch),
    error: mutation.error ? toDisplayError(mutation.error) : null,
    isPending: mutation.isPending,
    // When the latest update started (0 before any), so a screen can show
    // each failure once.
    submittedAt: mutation.submittedAt,
  };
}
