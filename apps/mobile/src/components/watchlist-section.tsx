import type { Cryptocurrency, DisplayError } from "@crypto-markets/api";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { CryptocurrencyRow } from "@/components/cryptocurrency-row";
import type { CurrencyCode } from "@/constants/currencies";
import { type ThemeColors, useThemeColors } from "@/constants/theme";

type WatchlistSectionProps = {
  coins: Cryptocurrency[];
  currency: CurrencyCode;
  error: DisplayError | null;
  isLoading: boolean;
  onRetry: () => void;
  onRowPress: (id: string) => void;
};

// The user's watched coins, above the top 10. Small and inline: its loading,
// empty and error states never take over the screen, so the top 10 stays
// usable whatever happens to the watchlist API.
export function WatchlistSection({
  coins,
  currency,
  error,
  isLoading,
  onRetry,
  onRowPress,
}: WatchlistSectionProps) {
  const colors = useThemeColors();
  const styles = createStyles(colors);
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.label}>
        WATCHLIST
      </Text>
      {coins.length > 0 ? (
        // Ranked within the watchlist (coins arrive by market cap): 1, 2, 3
        // reads better here than global ranks like 1, 14, 2381.
        coins.map((coin, index) => (
          <CryptocurrencyRow
            currency={currency}
            item={coin}
            key={coin.id}
            onRowPress={onRowPress}
            rank={index + 1}
          />
        ))
      ) : isLoading ? (
        <View style={styles.box}>
          <ActivityIndicator
            accessibilityLabel="Loading your watchlist"
            color={colors.accent}
          />
        </View>
      ) : error ? (
        // With coins on screen, a failed refresh is a toast instead (dashboard).
        <View style={styles.box}>
          <Text style={styles.message}>
            {error.kind === "offline"
              ? "Can't connect to load your watchlist."
              : "Couldn't load your watchlist."}
          </Text>
          <Pressable
            accessibilityLabel="Try loading your watchlist again"
            accessibilityRole="button"
            hitSlop={8}
            onPress={onRetry}
          >
            {({ pressed }) => (
              <Text style={[styles.retry, pressed && styles.pressed]}>
                Try again
              </Text>
            )}
          </Pressable>
        </View>
      ) : (
        <View style={styles.box}>
          <Text style={styles.message}>
            Tap the star on a coin to follow it here.
          </Text>
        </View>
      )}
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    section: {
      marginBottom: 12,
    },
    label: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: "700",
      letterSpacing: 1.2,
      marginBottom: 12,
    },
    box: {
      alignItems: "center",
      borderColor: colors.border,
      borderRadius: 16,
      borderStyle: "dashed",
      borderWidth: 1,
      gap: 8,
      justifyContent: "center",
      minHeight: 76,
      padding: 16,
    },
    message: {
      color: colors.textSecondary,
      fontSize: 14,
      textAlign: "center",
    },
    retry: {
      color: colors.accent,
      fontSize: 14,
      fontWeight: "700",
    },
    pressed: {
      opacity: 0.6,
    },
  });
}
