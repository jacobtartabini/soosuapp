import { describe, expect, it } from "vitest";
import { reasonLabel, REPORT_REASONS, safetyMessage } from "./safety";

describe("safetyMessage", () => {
  it("explains each database refusal in plain words", () => {
    expect(safetyMessage({ message: "blocked_words" })).toMatch(/word we don't allow/);
    expect(safetyMessage({ message: "account_suspended" })).toMatch(/suspended/);
    expect(safetyMessage({ message: "ride_unavailable" })).toMatch(/another ride/);
  });

  it("passes other errors through and never shows an empty message", () => {
    expect(safetyMessage({ message: "Network down" })).toBe("Network down");
    expect(safetyMessage(null)).toBe("Please try again.");
  });
});

describe("report reasons", () => {
  it("labels known reasons and falls back to the raw value", () => {
    expect(REPORT_REASONS.map((r) => r.value)).toEqual(["offensive", "harassment", "unsafe", "spam", "other"]);
    expect(reasonLabel("spam")).toBe("Spam or not a real ride");
    expect(reasonLabel("old_value")).toBe("old_value");
  });
});
