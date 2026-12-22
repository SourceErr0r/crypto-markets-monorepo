import * as SecureStore from "expo-secure-store";

import { loadColorScheme, saveColorScheme } from "@/utils/theme-store";

jest.mock("expo-secure-store", () => {
  const values = new Map<string, string>();
  return {
    getItemAsync: jest.fn(async (key: string) => values.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => {
      values.set(key, value);
    }),
  };
});

describe("theme store", () => {
  it("follows the system setting when nothing is saved", async () => {
    await expect(loadColorScheme()).resolves.toBeNull();
  });

  it("loads the saved choice", async () => {
    await saveColorScheme("light");

    await expect(loadColorScheme()).resolves.toBe("light");
  });

  it("follows the system setting when the saved value is unknown", async () => {
    // Say, a "sepia" theme saved by a later version of the app.
    await SecureStore.setItemAsync("app.colorScheme", "sepia");

    await expect(loadColorScheme()).resolves.toBeNull();
  });
});
