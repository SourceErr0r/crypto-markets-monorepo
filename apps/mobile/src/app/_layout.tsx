import {
  ApiClientProvider,
  createApiClient,
  createWatchlistClient,
  retryDelay,
  shouldRetry,
  WatchlistClientProvider,
} from "@crypto-markets/api";
import {
  focusManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { DarkTheme, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { AppState, Platform } from "react-native";

import { theme } from "@/constants/theme";
import { secureTokenStore } from "@/utils/token-store";

// The app talks to our API proxy (apps/proxy), which holds the CoinGecko key.
// Not a secret: EXPO_PUBLIC_* values are inlined into the bundle.
// Without it, use `wrangler dev` on this machine. The Android emulator reaches
// the host at 10.0.2.2, not localhost, so iOS and Android can run side by side.
const LOCAL_HOST =
  Platform.OS === "android" ? "http://10.0.2.2" : "http://localhost";
const apiClient = createApiClient(
  process.env.EXPO_PUBLIC_API_BASE_URL || `${LOCAL_HOST}:8787`,
);

// The watchlist API (apps/api, `pnpm api`). The client signs up an anonymous
// user on first use and keeps the token in SecureStore.
const watchlistClient = createWatchlistClient(
  process.env.EXPO_PUBLIC_WATCHLIST_API_URL || `${LOCAL_HOST}:8788`,
  { tokenStore: secureTokenStore },
);

// Each query in @crypto-markets/api sets its own staleTime; this is the
// fallback for any query that doesn't. The retry policy lives in the API
// package so every app backs off the same way.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      retry: shouldRetry,
      retryDelay,
    },
  },
});

// React Navigation's own theme defaults to light. Its background shows behind
// screens while they slide in and out, and iOS 26 header buttons follow it, so
// both flashed white against the dark screens.
const navigationTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: theme.colors.background,
    card: theme.colors.background,
    text: theme.colors.text,
    border: theme.colors.border,
    primary: theme.colors.accent,
  },
};

export default function RootLayout() {
  // React Native has no window focus events. Without this, TanStack Query never
  // sees the app come back to the foreground, so stale data (say, a watchlist
  // changed on another device) waits for the next mount or pull-to-refresh.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (status) => {
      focusManager.setFocused(status === "active");
    });
    return () => subscription.remove();
  }, []);

  return (
    <ApiClientProvider client={apiClient}>
      <WatchlistClientProvider client={watchlistClient}>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider value={navigationTheme}>
            <StatusBar style="light" />
            <Stack
              screenOptions={{
                contentStyle: { backgroundColor: theme.colors.background },
                headerStyle: { backgroundColor: theme.colors.background },
                headerTintColor: theme.colors.text,
                headerShadowVisible: false,
              }}
            >
              <Stack.Screen
                name="index"
                options={{ headerShown: false, title: "Market overview" }}
              />
              <Stack.Screen
                name="coin/[id]"
                options={{
                  title: "Coin details",
                  animation: "slide_from_right",
                  gestureEnabled: true,
                  headerBackButtonDisplayMode: "minimal",
                }}
              />
              <Stack.Screen
                name="markets"
                options={{
                  title: "All markets",
                  animation: "slide_from_right",
                  headerBackButtonDisplayMode: "minimal",
                }}
              />
              <Stack.Screen
                name="search"
                options={{
                  headerShown: false,
                  presentation: "modal",
                  animation: "slide_from_bottom",
                }}
              />
            </Stack>
          </ThemeProvider>
        </QueryClientProvider>
      </WatchlistClientProvider>
    </ApiClientProvider>
  );
}
