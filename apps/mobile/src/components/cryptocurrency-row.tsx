import { Image, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import type { Cryptocurrency } from "@crypto-markets/api";

import type { CurrencyCode } from "@/constants/currencies";
import { type ThemeColors, useThemeColors } from "@/constants/theme";
import { formatMarketCap, formatPrice } from "@/utils/formatters";

type CryptocurrencyRowProps = {
  item: Cryptocurrency;
  currency: CurrencyCode;
  onRowPress: (id: string) => void;
  // The number shown on the left. Defaults to the global market cap rank; a
  // short list like the watchlist shows each coin's place in the list.
  rank?: number;
};

export function CryptocurrencyRow({
  item,
  currency,
  onRowPress,
  rank,
}: CryptocurrencyRowProps) {
  const styles = createStyles(useThemeColors());
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={`View ${item.name} details`}
      style={styles.row}
      onPress={() => onRowPress(item.id)}
    >
      <Text style={styles.rank}>{rank ?? item.market_cap_rank ?? "—"}</Text>
      {item.image ? (
        <Image
          accessibilityLabel={`${item.name} logo`}
          source={{ uri: item.image }}
          style={styles.coinImage}
        />
      ) : (
        // Keep the row aligned when a coin has no logo.
        <View style={styles.coinImage} />
      )}
      <View style={styles.coinDetails}>
        <Text numberOfLines={1} style={styles.coinName}>
          {item.name}
        </Text>
        <Text style={styles.symbol}>{item.symbol.toUpperCase()}</Text>
      </View>
      <View style={styles.priceDetails}>
        <Text style={styles.price}>
          {formatPrice(item.current_price, currency)}
        </Text>
        <Text numberOfLines={1} style={styles.marketCap}>
          {formatMarketCap(item.market_cap, currency)}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    row: {
      alignItems: "center",
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderRadius: 16,
      borderWidth: 1,
      flexDirection: "row",
      marginBottom: 12,
      minHeight: 76,
      paddingHorizontal: 12,
    },
    rank: {
      color: colors.textSecondary,
      fontSize: 14,
      fontWeight: "600",
      textAlign: "center",
      width: 28,
    },
    coinImage: {
      height: 40,
      marginLeft: 8,
      width: 40,
    },
    coinDetails: {
      flex: 1,
      marginLeft: 12,
    },
    coinName: {
      color: colors.text,
      fontSize: 16,
      fontWeight: "600",
    },
    symbol: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: "600",
      marginTop: 3,
    },
    priceDetails: {
      alignItems: "flex-end",
      marginLeft: 12,
    },
    price: {
      color: colors.text,
      fontSize: 16,
      fontWeight: "700",
    },
    marketCap: {
      color: colors.textSecondary,
      fontSize: 11,
      marginTop: 4,
      maxWidth: 120,
    },
  });
}
