import { Stack, useLocalSearchParams } from "expo-router";
import { ScrollView, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  useCryptocurrencyDetails,
  useToggleWatchlist,
} from "@crypto-markets/api";

import { CoinAbout } from "@/components/coin-about";
import { LoadState, MutedText } from "@/components/coin-details-ui";
import { CoinHero } from "@/components/coin-hero";
import {
  AllTimePrices,
  DayRange,
  MarketOverview,
  Supply,
} from "@/components/coin-market-sections";
import CoinPriceHistory from "@/components/coin-price-history";
import {
  currencies,
  currencyCodes,
  type CurrencyCode,
} from "@/constants/currencies";
import { Toast } from "@/components/toast";
import { WatchlistButton } from "@/components/watchlist-button";
import { type ThemeColors, useThemeColors } from "@/constants/theme";
import { formatDate } from "@/utils/coin-details";
import {
  refreshErrorMessage,
  watchlistErrorMessage,
} from "@/utils/error-copy";

export default function CryptocurrencyDetailsScreen() {
  const styles = createStyles(useThemeColors());
  const params = useLocalSearchParams<{
    id: string;
    name?: string;
    currency?: string;
  }>();
  const { id, name } = params;
  const currency =
    currencyCodes.find((code) => code === params.currency) ?? currencyCodes[0];

  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={styles.screen}>
      <Stack.Screen options={{ title: name || id || "Coin details" }} />
      {id ? (
        <CoinDetails key={id} id={id} name={name} currency={currency} />
      ) : (
        <MutedText>No coin selected.</MutedText>
      )}
    </SafeAreaView>
  );
}

function CoinDetails({
  id,
  name,
  currency,
}: {
  id: string;
  name?: string;
  currency: CurrencyCode;
}) {
  const styles = createStyles(useThemeColors());
  const { data: coin, error, errorUpdatedAt, retry, updatedAt } =
    useCryptocurrencyDetails(id, currency);
  const watchlist = useToggleWatchlist(id);

  // Shown while the details load too: starring doesn't need them.
  const header = (
    <Stack.Screen
      options={{
        headerRight: () => (
          <WatchlistButton
            coinName={coin?.name ?? name ?? id}
            disabled={watchlist.isLoading}
            isWatched={watchlist.isWatched}
            onPress={watchlist.toggle}
          />
        ),
      }}
    />
  );
  // The star has already flipped back; say why.
  const watchlistToast = watchlist.error && (
    <Toast
      key={watchlist.errorKey}
      message={watchlistErrorMessage(watchlist.error)}
    />
  );

  if (!coin)
    return (
      <>
        {header}
        <LoadState error={error} retry={retry} label="Loading coin details…" />
        {watchlistToast}
      </>
    );

  return (
    <>
      {header}
      <ScrollView contentContainerStyle={styles.content}>
        <CoinHero coin={coin} currency={currency} />
        <CoinPriceHistory id={id} currency={currency} />
        <MarketOverview coin={coin} currency={currency} />
        <DayRange coin={coin} currency={currency} />
        <Supply coin={coin} />
        <AllTimePrices coin={coin} currency={currency} />
        <CoinAbout coin={coin} />
        <Text style={styles.footer}>
          Data from CoinGecko · {currencies[currency].code}
          {coin.last_updated ? `\nUpdated ${formatDate(coin.last_updated)}` : ""}
        </Text>
      </ScrollView>
      {error && (
        <Toast
          key={errorUpdatedAt}
          message={refreshErrorMessage(error, updatedAt)}
        />
      )}
      {/* Separate: a tap's error stays set after its toast fades, and must
          not hide later refresh errors. */}
      {watchlistToast}
    </>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: { padding: 24, gap: 20 },
    footer: {
      color: colors.textSecondary,
      textAlign: "center",
      fontSize: 12,
      lineHeight: 20,
      paddingBottom: 8,
    },
  });
}
