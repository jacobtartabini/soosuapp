import { beforeEach, describe, expect, it, vi } from "vitest";

type AuthCallback = (event: string, session: unknown) => void;
const auth = vi.hoisted(() => ({ callback: null as unknown, updateUser: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: (cb: unknown) => { auth.callback = cb; },
      updateUser: auth.updateUser,
    },
  },
}));

import { initAccessibility, parseSaved, setAccessibility } from "./accessibility";

const emit = (event: string, accessibility?: unknown) =>
  (auth.callback as AuthCallback)(event, { user: { user_metadata: { accessibility } } });
const isOn = (key: string) => document.documentElement.classList.contains(`a11y-${key}`);

describe("accessibility settings", () => {
  beforeEach(() => {
    const stored = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    });
    auth.updateUser.mockReset().mockResolvedValue({ error: null });
    initAccessibility();
  });

  it("starts with everything off, and ignores damaged saved data", () => {
    expect(document.documentElement.className).not.toContain("a11y-");
    expect(parseSaved({ text: "yes", contrast: true, other: true })).toEqual({ contrast: true });
    expect(parseSaved(null)).toEqual({});
  });

  it("applies the account's settings on sign-in and keeps them after sign-out", () => {
    emit("SIGNED_IN", { text: true });
    expect(isOn("text")).toBe(true);
    (auth.callback as AuthCallback)("SIGNED_OUT", null);
    expect(isOn("text")).toBe(true);
  });

  it("does not carry one member's settings over to the next", () => {
    emit("SIGNED_IN", { text: true });
    emit("SIGNED_IN", undefined);
    expect(isOn("text")).toBe(false);
  });

  it("applies at once and ends up saving every quick change", async () => {
    const saves = [setAccessibility("contrast", true), setAccessibility("links", true)];
    expect(isOn("contrast") && isOn("links")).toBe(true);
    expect(await Promise.all(saves)).toEqual([true, true]);
    expect(auth.updateUser).toHaveBeenLastCalledWith({ data: { accessibility: { contrast: true, links: true } } });
  });

  it("keeps the setting on but reports a failed save", async () => {
    auth.updateUser.mockResolvedValue({ error: new Error("offline") });
    expect(await setAccessibility("targets", true)).toBe(false);
    expect(isOn("targets")).toBe(true);
  });
});
