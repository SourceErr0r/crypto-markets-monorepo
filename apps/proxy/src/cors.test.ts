import { describe, expect, it } from "vitest";

import { isAllowedOrigin } from "./cors";

const ALLOWED = ["https://web.example.dev", "https://*-web.example.dev"];

describe("isAllowedOrigin", () => {
  it.each([
    "https://web.example.dev",
    "https://pr-24-web.example.dev",
    "https://1a2b3c4d-web.example.dev",
    "http://localhost:3000",
    "http://localhost",
  ])("allows %s", (origin) => {
    expect(isAllowedOrigin(origin, ALLOWED)).toBe(true);
  });

  it.each([
    "https://evil.example",
    "http://web.example.dev", // wrong scheme
    "https://web.example.dev.evil.example", // suffix of ours, host of theirs
    "https://evil.example/-web.example.dev", // not a real origin, but must not match
    "https://x.y-web.example.dev", // "*" never spans a dot
    "https://-web.example.dev", // "*" needs at least one character
    "https://localhost:3000", // only http://localhost
    "http://localhost.evil.example",
    "null", // sandboxed iframes and file:// pages
  ])("refuses %s", (origin) => {
    expect(isAllowedOrigin(origin, ALLOWED)).toBe(false);
  });
});
