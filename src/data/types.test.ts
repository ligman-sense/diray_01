import { expect, it } from "vitest";
import { moveDay, paragraph, wordCount } from "./types";
it("advances calendar dates across months", () =>
  expect(moveDay("2024-02-29", 1)).toBe("2024-03-01"));
it("preserves paragraph boundaries and counts whitespace-separated words", () => {
  expect(paragraph("One\n\nTwo").content).toHaveLength(3);
  expect(wordCount(" One \n Two ")).toBe(2);
});
