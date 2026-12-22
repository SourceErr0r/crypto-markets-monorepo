import { router } from "expo-router";
import { useState } from "react";
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import {
  DEFAULT_PREFERENCES,
  useCryptocurrencies,
  usePreferences,
  useUpdatePreferences,
  useWatchlistMarkets,
} from "@crypto-markets/api";

import { CryptocurrencyRow } from "@/components/cryptocurrency-row";
import { CurrencyMenu } from "@/components/currency-menu";
import { SearchButton } from "@/components/search-button";
import { StateMessage } from "@/components/state-message";
import { ThemeButton } from "@/components/theme-button";
import { Toast } from "@/components/toast";
import { UpdatedLabel } from "@/components/updated-label";
import { WatchlistSection } from "@/components/watchlist-section";
import type { CurrencyCode } from "@/constants/currencies";
import { type ThemeColors, useThemeColors } from "@/constants/theme";
import {
  preferencesErrorMessage,
  refreshErrorMessage,
} from "@/utils/error-copy";
import { applyColorScheme, saveColorScheme } from "@/utils/theme-store";

export default function DashboardScreen() {
  const styles = createStyles(useThemeColors());
  const scheme = useColorScheme() === "light" ? "light" : "dark";
  // When saving the theme choice last failed, as the toast's key.
  const [themeSaveFailedAt, setThemeSaveFailedAt] = useState<number | null>(
    null,
  );
  const insets = useSafeAreaInsets();
  const { preferences } = usePreferences();
  const savePreferences = useUpdatePreferences();
  // A choice made on this device this session. It wins over the saved value,
  // so the menu works while preferences load, when the watchlist API is down,
  // and after a failed save (which would otherwise switch back).
  const [chosenCurrency, setChosenCurrency] = useState<CurrencyCode | null>(
    null,
  );
  // The saved currency once it loads. Until then, the default: the top 10
  // shouldn't wait on a second API.
  const currency =
    chosenCurrency ?? preferences?.currency ?? DEFAULT_PREFERENCES.currency;
  const {
    cryptocurrencies,
    error,
    errorUpdatedAt,
    isLoading,
    isRefreshing,
    refresh,
    updatedAt,
  } = useCryptocurrencies(currency);
  const watchlist = useWatchlistMarkets(currency);

  const handleCryptocurrencyPress = (id: string) => {
    const coin = [...watchlist.coins, ...cryptocurrencies].find(
      (item) => item.id === id,
    );

    router.push({
      pathname: "/coin/[id]",
      params: { id, currency, name: coin?.name ?? id },
    });
  };

  const handleSeeAllPress = () => {
    router.push({ pathname: "/markets", params: { currency } });
  };

  const handleSearchPress = () => {
    router.push({ pathname: "/search", params: { currency } });
  };

  const handleCurrencySelect = (nextCurrency: CurrencyCode) => {
    setChosenCurrency(nextCurrency);
    savePreferences.update({ currency: nextCurrency });
  };

  // The new theme applies at once. Saving only matters for the next launch, so
  // a failed save is a warning, not a reason to switch back.
  const handleThemeToggle = () => {
    const nextScheme = scheme === "dark" ? "light" : "dark";
    applyColorScheme(nextScheme);
    setThemeSaveFailedAt(null);
    saveColorScheme(nextScheme).catch(() => setThemeSaveFailedAt(Date.now()));
  };

  const handleRefresh = () => {
    refresh();
    watchlist.refresh();
  };

  // A failed refresh. The top 10 first, as the main content; both usually
  // fail together (offline), and one toast is enough.
  const refreshToast =
    error && cryptocurrencies.length > 0 ? (
      <Toast key={errorUpdatedAt} message={refreshErrorMessage(error, updatedAt)} />
    ) : watchlist.error && watchlist.coins.length > 0 ? (
      <Toast
        key={`watchlist-${watchlist.errorUpdatedAt}`}
        message={refreshErrorMessage(watchlist.error, watchlist.updatedAt)}
      />
    ) : null;

  const emptyState = isLoading ? (
    <StateMessage
      loading
      title="Loading market data"
      message="Fetching the top cryptocurrencies."
    />
  ) : error ? (
    <StateMessage title="Failed to load" message={error.message} onRetry={refresh} />
  ) : (
    <StateMessage
      title="No cryptocurrencies found"
      message="Pull down to refresh the market data."
    />
  );

  return (
    <SafeAreaView edges={["top"]} style={styles.screen}>
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <Text style={styles.eyebrow}>CRYPTOCURRENCY</Text>
          <View style={styles.headerActions}>
            <ThemeButton onPress={handleThemeToggle} scheme={scheme} />
            <SearchButton onPress={handleSearchPress} />
            <CurrencyMenu
              currency={currency}
              onSelect={handleCurrencySelect}
            />
          </View>
        </View>
        <Text style={styles.title}>Market overview</Text>
        <Text style={styles.subtitle}>
          Top cryptocurrencies by market capitalisation.
        </Text>
      </View>
      <FlatList
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: 24 + insets.bottom },
          cryptocurrencies.length === 0 && styles.emptyListContent,
        ]}
        data={cryptocurrencies}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={emptyState}
        ListHeaderComponent={
          <>
            <WatchlistSection
              coins={watchlist.coins}
              currency={currency}
              error={watchlist.error}
              isLoading={watchlist.isLoading}
              onRetry={watchlist.refresh}
              onRowPress={handleCryptocurrencyPress}
            />
            <View style={styles.listLabelRow}>
              <Text style={styles.listLabel}>TOP 10 BY MARKET CAP</Text>
              <Pressable
                accessibilityLabel="See all markets"
                accessibilityRole="link"
                hitSlop={12}
                onPress={handleSeeAllPress}
              >
                {({ pressed }) => (
                  <Text style={[styles.seeAll, pressed && styles.seeAllPressed]}>
                    See all
                  </Text>
                )}
              </Pressable>
            </View>
          </>
        }
        ListFooterComponent={
          updatedAt === null ? null : (
            <UpdatedLabel style={styles.updatedAt} updatedAt={updatedAt} />
          )
        }
        onRefresh={handleRefresh}
        refreshing={isRefreshing || watchlist.isRefreshing}
        renderItem={({ item }) => (
          <CryptocurrencyRow
            currency={currency}
            item={item}
            onRowPress={handleCryptocurrencyPress}
          />
        )}
        showsVerticalScrollIndicator={false}
        style={styles.list}
      />
      {/* With nothing to show, errors fill their section instead. */}
      {refreshToast}
      {/* Separate: a save error stays set after its toast fades, and must not
          hide later refresh errors. */}
      {savePreferences.error && (
        <Toast
          key={`preferences-${savePreferences.submittedAt}`}
          message={preferencesErrorMessage(savePreferences.error)}
        />
      )}
      {themeSaveFailedAt !== null && (
        <Toast
          key={`theme-${themeSaveFailedAt}`}
          message="Couldn't save your theme. It will reset when the app restarts."
        />
      )}
    </SafeAreaView>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.background,
    },
    listContent: {
      paddingHorizontal: 24,
    },
    list: {
      flex: 1,
    },
    emptyListContent: {
      flexGrow: 1,
    },
    header: {
      paddingTop: 32,
      paddingBottom: 24,
      paddingHorizontal: 24,
      gap: 8,
      zIndex: 1,
    },
    headerTopRow: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
    },
    headerActions: {
      alignItems: "center",
      flexDirection: "row",
      gap: 8,
    },
    eyebrow: {
      color: colors.accent,
      fontSize: 12,
      fontWeight: "700",
      letterSpacing: 1.4,
    },
    title: {
      color: colors.text,
      fontSize: 32,
      fontWeight: "700",
      letterSpacing: -0.5,
    },
    subtitle: {
      color: colors.textSecondary,
      fontSize: 16,
      lineHeight: 24,
    },
    updatedAt: {
      color: colors.textSecondary,
      fontSize: 12,
      marginTop: 16,
      textAlign: "center",
    },
    listLabelRow: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: 12,
    },
    listLabel: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: "700",
      letterSpacing: 1.2,
    },
    seeAll: {
      color: colors.accent,
      fontSize: 14,
      fontWeight: "700",
    },
    seeAllPressed: {
      opacity: 0.6,
    },
  });
}
