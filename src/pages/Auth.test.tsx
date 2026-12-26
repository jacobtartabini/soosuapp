import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { createFakeSupabase } from "@/test/fakeSupabase";

const mocks = vi.hoisted(() => ({ supabase: null as unknown, login: vi.fn() }));

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => true, getPlatform: () => "ios" },
}));
vi.mock("@capacitor/app", () => ({ App: { addListener: vi.fn() } }));
vi.mock("@capacitor/browser", () => ({ Browser: { open: vi.fn(), close: vi.fn() } }));
vi.mock("@capgo/capacitor-social-login", () => ({
  SocialLogin: { initialize: vi.fn(), login: mocks.login, logout: vi.fn() },
}));
vi.mock("@/integrations/supabase/client", () => ({
  get supabase() {
    return mocks.supabase;
  },
}));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

async function renderAuth() {
  vi.resetModules();
  vi.stubEnv("VITE_GOOGLE_WEB_CLIENT_ID", "");
  vi.stubEnv("VITE_GOOGLE_IOS_CLIENT_ID", "");
  const fake = createFakeSupabase({}, { userId: "u1", email: "a@b.c" });
  await fake.supabase.auth.signOut();
  mocks.supabase = fake.supabase;
  const { default: Auth } = await import("./Auth");
  const { Toaster } = await import("@/components/ui/toaster");
  render(
    <MemoryRouter>
      <Toaster />
      <Auth />
    </MemoryRouter>,
  );
}

describe("sign-in screen in the iPhone app", () => {
  it("offers Apple but hides Google until its client IDs are set", async () => {
    await renderAuth();
    expect(screen.getByRole("button", { name: /Continue with Apple/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Continue with Google/ })).toBeNull();
  });

  it("stays quiet when the member closes the Apple sheet", async () => {
    mocks.login.mockRejectedValue(Object.assign(new Error("canceled"), { code: "USER_CANCELLED" }));
    await renderAuth();
    const apple = screen.getByRole("button", { name: /Continue with Apple/ });
    fireEvent.click(apple);
    await waitFor(() => expect((apple as HTMLButtonElement).disabled).toBe(false));
    expect(screen.queryByText("Couldn't continue")).toBeNull();
  });

  it("shows a real Apple failure", async () => {
    mocks.login.mockRejectedValue(new Error("Apple did not respond"));
    await renderAuth();
    fireEvent.click(screen.getByRole("button", { name: /Continue with Apple/ }));
    expect(await screen.findByText("Couldn't continue")).toBeTruthy();
  });
});
