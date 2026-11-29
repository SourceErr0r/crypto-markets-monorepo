import { SymbolView } from "expo-symbols";
import { Pressable, StyleSheet } from "react-native";

import { theme } from "@/constants/theme";

type WatchlistButtonProps = {
  coinName: string;
  isWatched: boolean;
  // While the watchlist first loads, we don't know which way a tap would go.
  disabled?: boolean;
  onPress: () => void;
};

// A star that adds or removes a coin. Presentational: the screen owns the
// watchlist state and shows any error.
export function WatchlistButton({
  coinName,
  isWatched,
  disabled = false,
  onPress,
}: WatchlistButtonProps) {
  return (
    <Pressable
      // The label says what a tap will do, which reads better than a fixed
      // label plus a "selected" state.
      accessibilityLabel={
        isWatched
          ? `Remove ${coinName} from watchlist`
          : `Add ${coinName} to watchlist`
      }
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        (pressed || disabled) && styles.dimmed,
      ]}
    >
      <SymbolView
        name={
          isWatched
            ? { ios: "star.fill", android: "star", web: "star" }
            : { ios: "star", android: "star_border", web: "star_border" }
        }
        size={22}
        tintColor={isWatched ? theme.colors.accent : theme.colors.text}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 36,
    minWidth: 36,
  },
  dimmed: {
    opacity: 0.5,
  },
});
