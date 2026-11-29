import { fireEvent, render, screen } from "@testing-library/react-native";

import { WatchlistButton } from "@/components/watchlist-button";

describe("WatchlistButton", () => {
  it("offers to add a coin that isn't watched", () => {
    const onPress = jest.fn();
    render(<WatchlistButton coinName="Bitcoin" isWatched={false} onPress={onPress} />);

    fireEvent.press(screen.getByRole("button", { name: "Add Bitcoin to watchlist" }));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("offers to remove a watched coin", () => {
    render(<WatchlistButton coinName="Bitcoin" isWatched onPress={jest.fn()} />);

    expect(
      screen.getByRole("button", { name: "Remove Bitcoin from watchlist" }),
    ).toBeOnTheScreen();
  });

  it("ignores taps while the watchlist is loading", () => {
    const onPress = jest.fn();
    render(
      <WatchlistButton coinName="Bitcoin" disabled isWatched={false} onPress={onPress} />,
    );
    const button = screen.getByRole("button", { name: "Add Bitcoin to watchlist" });

    fireEvent.press(button);

    expect(button).toBeDisabled();
    expect(onPress).not.toHaveBeenCalled();
  });
});
