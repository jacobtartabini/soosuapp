import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Display settings each member picks on their profile page. They are saved with
 * the member's sign-in account, so they follow them to every device, and copied
 * to this device so they apply before the app has loaded or signed in.
 */
export const ACCESSIBILITY_KEYS = ["contrast", "text", "targets", "links", "motion"] as const;
export type AccessibilityKey = (typeof ACCESSIBILITY_KEYS)[number];
export type AccessibilitySettings = Record<AccessibilityKey, boolean>;

const STORAGE_KEY = "accessibility";

const prefers = (query: string) => typeof window.matchMedia === "function" && window.matchMedia(query).matches;

/** Someone who has never touched a switch gets what their phone or computer asks for. */
function deviceDefaults(): AccessibilitySettings {
  return {
    contrast: prefers("(prefers-contrast: more)"),
    text: false,
    targets: false,
    links: false,
    motion: prefers("(prefers-reduced-motion: reduce)"),
  };
}

/** Keeps only known settings, so old or damaged saved data can't break anything. */
export function parseSaved(value: unknown): Partial<AccessibilitySettings> {
  const saved: Partial<AccessibilitySettings> = {};
  if (!value || typeof value !== "object") return saved;
  for (const key of ACCESSIBILITY_KEYS) {
    const setting = (value as Record<string, unknown>)[key];
    if (typeof setting === "boolean") saved[key] = setting;
  }
  return saved;
}

let saved: Partial<AccessibilitySettings> = {};
let current: AccessibilitySettings = { contrast: false, text: false, targets: false, links: false, motion: false };
let pendingSaves = 0;
let lastSave: Promise<unknown> = Promise.resolve();
const listeners = new Set<() => void>();

function apply(next: Partial<AccessibilitySettings>) {
  saved = next;
  current = { ...deviceDefaults(), ...next };
  for (const key of ACCESSIBILITY_KEYS) {
    document.documentElement.classList.toggle(`a11y-${key}`, current[key]);
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage can be blocked or full. The settings still apply until the app closes.
  }
  listeners.forEach((notify) => notify());
}

export function initAccessibility() {
  let onDevice: unknown = null;
  try {
    onDevice = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
  } catch {
    // Unreadable: start from the device defaults.
  }
  apply(parseSaved(onDevice));

  supabase.auth.onAuthStateChange((event, session) => {
    // Signing out keeps the settings, so the sign-in screen stays readable.
    // USER_UPDATED is our own save coming back, possibly behind a newer change.
    if (!session || event === "USER_UPDATED" || pendingSaves > 0) return;
    apply(parseSaved(session.user.user_metadata?.accessibility));
  });
}

/** Applies a setting right away. Resolves to false if it couldn't be saved to the account. */
export async function setAccessibility(key: AccessibilityKey, on: boolean): Promise<boolean> {
  apply({ ...saved, [key]: on });
  pendingSaves++;
  // One save at a time, each with the newest settings, so quick taps can't
  // leave an older choice on the account.
  const save = lastSave.then(() => supabase.auth.updateUser({ data: { accessibility: saved } }));
  lastSave = save.catch(() => undefined);
  try {
    const { error } = await save;
    return !error;
  } catch {
    return false;
  } finally {
    pendingSaves--;
  }
}

export function useAccessibility(): AccessibilitySettings {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => current,
  );
}
