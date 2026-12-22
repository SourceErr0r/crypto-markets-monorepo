import { SymbolView } from "expo-symbols";
import { Platform, Pressable, StyleSheet } from "react-native";
import Svg, { Path } from "react-native-svg";

import { useThemeColors } from "@/constants/theme";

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
      <StarIcon filled={isWatched} />
    </Pressable>
  );
}

const STAR_SIZE = 22;

// iOS has native filled and outline stars (SF Symbols). On Android and web,
// expo-symbols draws Material Symbols from a font that only has outline
// icons, so draw the star ourselves: the same shape, filled or outlined.
function StarIcon({ filled }: { filled: boolean }) {
  const colors = useThemeColors();
  const color = filled ? colors.accent : colors.text;

  if (Platform.OS === "ios") {
    return (
      <SymbolView
        name={filled ? "star.fill" : "star"}
        size={STAR_SIZE}
        tintColor={color}
      />
    );
  }

  return (
    <Svg height={STAR_SIZE} viewBox="0 0 24 24" width={STAR_SIZE}>
      <Path
        d="M12 2.5l2.94 5.96 6.56.95-4.75 4.63 1.12 6.54L12 17.49l-5.87 3.09 1.12-6.54L2.5 9.41l6.56-.95z"
        fill={filled ? color : "none"}
        stroke={color}
        strokeLinejoin="round"
        strokeWidth={1.75}
      />
    </Svg>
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
