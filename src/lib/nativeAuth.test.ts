import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { createFakeSupabase } from "@/test/fakeSupabase";

const mocks = vi.hoisted(() => ({
  platform: "ios",
  native: true,
  supabase: null as unknown,
  login: vi.fn(),
  initialize: vi.fn(),
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: {
    isNativePlatform: () => mocks.native,
    getPlatform: () => mocks.platform,
  },
}));
vi.mock("@capacitor/app", () => ({ App: { addListener: vi.fn() } }));
vi.mock("@capacitor/browser", () => ({ Browser: { open: vi.fn(), close: vi.fn() } }));
vi.mock("@capgo/capacitor-social-login", () => ({
  SocialLogin: { initialize: mocks.initialize, login: mocks.login, logout: vi.fn() },
}));
vi.mock("@/integrations/supabase/client", () => ({
  get supabase() {
    return mocks.supabase;
  },
}));

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

async function load(env: Record<string, string> = {}) {
  vi.resetModules();
  vi.stubEnv("VITE_GOOGLE_WEB_CLIENT_ID", env.web ?? "");
  vi.stubEnv("VITE_GOOGLE_IOS_CLIENT_ID", env.ios ?? "");
  return import("./nativeAuth");
}

beforeEach(() => {
  mocks.platform = "ios";
  mocks.native = true;
  mocks.login.mockReset();
  mocks.initialize.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe("Apple sign-in on iPhone", () => {
  it("sends Apple the hashed nonce, Supabase the raw one, and saves Apple's name", async () => {
    const fake = createFakeSupabase(
      { profiles: [{ user_id: "u1", full_name: "privaterelay", onboarding_complete: false }] },
      { userId: "u1", email: "x@privaterelay.appleid.com" },
    );
    const signIn = vi.spyOn(fake.supabase.auth, "signInWithIdToken");
    mocks.supabase = fake.supabase;
    mocks.login.mockResolvedValue({
      provider: "apple",
      result: { idToken: "apple-jwt", profile: { user: "a", email: null, givenName: "Sam", familyName: "Lee" } },
    });

    const { signInWithOAuthProvider } = await load();
    await signInWithOAuthProvider("apple");

    const sentNonce = mocks.login.mock.calls[0][0].options.nonce;
    const { nonce: rawNonce, token, provider } = (signIn.mock.calls[0] as unknown[])[0] as { nonce: string; token: string; provider: string };
    expect(provider).toBe("apple");
    expect(token).toBe("apple-jwt");
    expect(sha256(rawNonce)).toBe(sentNonce);
    expect(fake.db.profiles[0].full_name).toBe("Sam Lee");
  });

  it("never overwrites a name the member already set", async () => {
    const fake = createFakeSupabase(
      { profiles: [{ user_id: "u1", full_name: "Samantha", onboarding_complete: true }] },
      { userId: "u1", email: "x@icloud.com" },
    );
    mocks.supabase = fake.supabase;
    mocks.login.mockResolvedValue({
      provider: "apple",
      result: { idToken: "apple-jwt", profile: { user: "a", email: null, givenName: "Sam", familyName: "Lee" } },
    });
    const { signInWithOAuthProvider } = await load();
    await signInWithOAuthProvider("apple");
    expect(fake.db.profiles[0].full_name).toBe("Samantha");
  });

  it("treats closing the Apple sheet as a cancel, not an error", async () => {
    const { isAuthCancelError } = await load();
    expect(isAuthCancelError(Object.assign(new Error("The operation couldn't be completed."), { code: "USER_CANCELLED" }))).toBe(true);
    expect(isAuthCancelError(new Error("Invalid login credentials"))).toBe(false);
  });
});

describe("Google sign-in availability", () => {
  it("is hidden on iPhone until both client IDs are set", async () => {
    expect((await load()).isGoogleSignInAvailable()).toBe(false);
    expect((await load({ web: "w.apps.googleusercontent.com" })).isGoogleSignInAvailable()).toBe(false);
    expect(
      (await load({ web: "w.apps.googleusercontent.com", ios: "i.apps.googleusercontent.com" })).isGoogleSignInAvailable(),
    ).toBe(true);
  });

  it("needs only the web client ID on Android", async () => {
    mocks.platform = "android";
    expect((await load({ web: "w.apps.googleusercontent.com" })).isGoogleSignInAvailable()).toBe(true);
  });

  it("always shows on the website", async () => {
    mocks.native = false;
    mocks.platform = "web";
    expect((await load()).isGoogleSignInAvailable()).toBe(true);
  });
});
