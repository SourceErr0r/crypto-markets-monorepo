import { useColorScheme } from 'react-native';

const dark = {
  background: '#080B14',
  surface: '#111525',
  surfaceElevated: '#181D30',
  border: '#293149',
  text: '#F7F8FC',
  textSecondary: '#A3ACC2',
  accent: '#8B5CF6',
  accentPressed: '#7445EE',
  // Text on an accent background.
  onAccent: '#F7F8FC',
  positive: '#2DD4BF',
  negative: '#FB7185',
};

export type ThemeColors = typeof dark;

// Darker accent and price-change colours than dark mode: the bright teal and
// rose fall well below 4.5:1 on white. Every text colour here passes WCAG AA
// on all three backgrounds.
const light: ThemeColors = {
  background: '#F6F7FB',
  surface: '#FFFFFF',
  surfaceElevated: '#EEF0F6',
  border: '#D8DCE7',
  text: '#0B1020',
  textSecondary: '#5A6478',
  accent: '#7C3AED',
  accentPressed: '#6D28D9',
  onAccent: '#FFFFFF',
  positive: '#0F766E',
  negative: '#BE123C',
};

export const palettes = { light, dark };

// The palette for the current scheme. useColorScheme follows the system
// setting, or the app's own choice once Appearance.setColorScheme has set one
// (see utils/theme-store.ts). Before either is known, dark: the splash is dark.
export function useThemeColors(): ThemeColors {
  return useColorScheme() === 'light' ? light : dark;
}
