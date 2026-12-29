import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { chunk, mapWithLimit } from "./notify";
import { isRideFullError } from "./member";

describe("bulk helpers", () => {
  it("splits everyone into batches without losing anyone", () => {
    const people = Array.from({ length: 1201 }, (_, i) => i);
    const batches = chunk(people, 500);
    expect(batches.map((b) => b.length)).toEqual([500, 500, 201]);
    expect(batches.flat()).toEqual(people);
  });

  it("never runs more than the limit at once and handles every item", async () => {
    let running = 0;
    let peak = 0;
    const seen: number[] = [];
    await mapWithLimit(Array.from({ length: 23 }, (_, i) => i), 5, async (n) => {
      peak = Math.max(peak, ++running);
      await new Promise((r) => setTimeout(r, 1));
      seen.push(n);
      running--;
    });
    expect(peak).toBe(5);
    expect(seen).toHaveLength(23);
  });
});

describe("isRideFullError", () => {
  it("recognises only the full-ride error", () => {
    expect(isRideFullError({ message: "ride_full" })).toBe(true);
    expect(isRideFullError({ message: "network down" })).toBe(false);
    expect(isRideFullError(null)).toBe(false);
  });
});
