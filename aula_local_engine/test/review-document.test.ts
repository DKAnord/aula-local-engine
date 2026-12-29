import { expect, it } from "vitest";
import { decodeStrictBase64 } from "../src/server-helpers.js";

it("round-trips an upload at the integration's 10 MiB limit", () => {
  const input = Buffer.alloc(10 * 1024 * 1024, 65);
  expect(decodeStrictBase64(input.toString("base64"))?.equals(input)).toBe(true);
});

it("retains whitespace, length, alphabet and padding checks", () => {
  for (const bad of ["", "AA", "A===", "A=B=", "AA*A", "====", "=AAA"]) {
    expect(decodeStrictBase64(bad)).toBeNull();
  }
  for (const text of ["A", "AB", "ABC"]) {
    const encoded = Buffer.from(text).toString("base64");
    expect(decodeStrictBase64(" " + encoded + "\n")?.toString()).toBe(text);
  }
});
