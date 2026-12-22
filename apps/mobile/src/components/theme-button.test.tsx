import { fireEvent, render, screen } from "@testing-library/react-native";

import { ThemeButton } from "@/components/theme-button";

describe("ThemeButton", () => {
  it("offers light mode while dark", () => {
    const onPress = jest.fn();
    render(<ThemeButton onPress={onPress} scheme="dark" />);

    fireEvent.press(screen.getByRole("button", { name: "Switch to light mode" }));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("offers dark mode while light", () => {
    render(<ThemeButton onPress={jest.fn()} scheme="light" />);

    expect(
      screen.getByRole("button", { name: "Switch to dark mode" }),
    ).toBeOnTheScreen();
  });
});
