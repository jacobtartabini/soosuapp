import { describe, expect, it } from "vitest";

import { monthsForLocale } from "./full-calendar";

describe("monthsForLocale", () => {
  it("starts at January in time zones behind UTC", () => {
    const before = process.env.TZ;
    process.env.TZ = "America/New_York";
    try {
      const months = monthsForLocale("en-US");
      expect(months[0]).toBe("January");
      expect(months[11]).toBe("December");
    } finally {
      if (before === undefined) delete process.env.TZ;
      else process.env.TZ = before;
    }
  });
});
