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
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { AppState, Platform, useColorScheme } from "react-native";

import { palettes } from "@/constants/theme";
import { applyColorScheme, loadColorScheme } from "@/utils/theme-store";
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

// React Navigation needs its own theme to match ours. Its background shows
// behind screens while they slide in and out, and iOS 26 header buttons follow
// it; with the wrong one, both flashed white against the dark screens.
function navigationTheme(scheme: "light" | "dark") {
  const base = scheme === "light" ? DefaultTheme : DarkTheme;
  const colors = palettes[scheme];
  return {
    ...base,
    colors: {
      ...base.colors,
      background: colors.background,
      card: colors.background,
      text: colors.text,
      border: colors.border,
      primary: colors.accent,
    },
  };
}

// Keep the (dark) splash up until the saved light/dark choice is applied, so
// the app never shows one theme and then switches to the other.
void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [isThemeReady, setIsThemeReady] = useState(false);
  const scheme = useColorScheme() === "light" ? "light" : "dark";
  const colors = palettes[scheme];

  // React Native has no window focus events. Without this, TanStack Query never
  // sees the app come back to the foreground, so stale data (say, a watchlist
  // changed on another device) waits for the next mount or pull-to-refresh.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (status) => {
      focusManager.setFocused(status === "active");
    });
    return () => subscription.remove();
  }, []);

  // Reading the device takes milliseconds, so nothing waits on the network.
  // If the read fails, follow the system setting rather than keep the splash.
  useEffect(() => {
    loadColorScheme()
      .then((saved) => saved && applyColorScheme(saved))
      .catch((error: unknown) => {
        console.warn("Couldn't read the saved theme", error);
      })
      .finally(() => {
        setIsThemeReady(true);
        SplashScreen.hide();
      });
  }, []);

  // Render nothing under the splash until then. setColorScheme updates the
  // value useColorScheme reads at once, so the first real render is already
  // in the right theme.
  if (!isThemeReady) return null;

  return (
    <ApiClientProvider client={apiClient}>
      <WatchlistClientProvider client={watchlistClient}>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider value={navigationTheme(scheme)}>
            <StatusBar style="auto" />
            <Stack
              screenOptions={{
                contentStyle: { backgroundColor: colors.background },
                headerStyle: { backgroundColor: colors.background },
                headerTintColor: colors.text,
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
