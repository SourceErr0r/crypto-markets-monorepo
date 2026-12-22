import * as SecureStore from "expo-secure-store";
import { Appearance } from "react-native";

export type ColorScheme = "light" | "dark";

// The user's light or dark choice, kept on this device only. Not a secret:
// SecureStore is simply the storage the app already has.
const COLOR_SCHEME_KEY = "app.colorScheme";

// The saved choice, or null to follow the system setting: nothing saved yet,
// or a value this version doesn't recognise.
export async function loadColorScheme(): Promise<ColorScheme | null> {
  const value = await SecureStore.getItemAsync(COLOR_SCHEME_KEY);
  return value === "light" || value === "dark" ? value : null;
}

// Switches the whole app, native elements included (alerts, keyboard, header
// buttons), and useColorScheme returns the choice from then on. The system
// setting is untouched.
export function applyColorScheme(scheme: ColorScheme) {
  Appearance.setColorScheme(scheme);
}

export function saveColorScheme(scheme: ColorScheme): Promise<void> {
  return SecureStore.setItemAsync(COLOR_SCHEME_KEY, scheme);
}
