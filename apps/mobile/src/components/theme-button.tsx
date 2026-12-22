import { SymbolView } from "expo-symbols";
import { Pressable, StyleSheet } from "react-native";

import { type ThemeColors, useThemeColors } from "@/constants/theme";
import type { ColorScheme } from "@/utils/theme-store";

type ThemeButtonProps = {
  scheme: ColorScheme;
  onPress: () => void;
};

// Toggles light and dark. The icon shows the current mode: a moon in dark
// mode, a sun in light mode.
export function ThemeButton({ scheme, onPress }: ThemeButtonProps) {
  const colors = useThemeColors();
  const styles = createStyles(colors);
  const isDark = scheme === "dark";

  return (
    <Pressable
      // Like the watchlist star, the label says what a tap will do.
      accessibilityLabel={isDark ? "Switch to light mode" : "Switch to dark mode"}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
    >
      <SymbolView
        name={
          isDark
            ? { ios: "moon.fill", android: "dark_mode", web: "dark_mode" }
            : { ios: "sun.max.fill", android: "light_mode", web: "light_mode" }
        }
        size={16}
        tintColor={colors.text}
      />
    </Pressable>
  );
}

// The same box as the search button, so the header buttons line up.
function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    button: {
      alignItems: "center",
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderRadius: 10,
      borderWidth: 1,
      justifyContent: "center",
      minHeight: 36,
      minWidth: 40,
    },
    buttonPressed: {
      backgroundColor: colors.surfaceElevated,
    },
  });
}
