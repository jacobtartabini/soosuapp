import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { format, addDays } from "date-fns";
import { createFakeSupabase, type FakeDb } from "@/test/fakeSupabase";

const holder = vi.hoisted(() => ({ supabase: null as unknown }));
vi.mock("@/integrations/supabase/client", () => ({
  get supabase() {
    return holder.supabase;
  },
}));

import { Toaster } from "@/components/ui/toaster";
import MemberLayout from "./MemberLayout";
import MemberHome from "./MemberHome";
import MemberSchedule from "./MemberSchedule";
import MemberSports from "./MemberSports";
import MemberRides from "./MemberRides";
import MemberMessages from "./MemberMessages";
import MemberProfile from "./MemberProfile";

// jsdom has no ResizeObserver; Radix's Switch needs one.
globalThis.ResizeObserver ||= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const ME = "user-me";
const DRIVER = "user-driver";
const day = (n: number) => format(addDays(new Date(), n), "yyyy-MM-dd");

function seed(overrides: Partial<FakeDb> = {}): FakeDb {
  return {
    profiles: [
      { user_id: ME, full_name: "", email: "me@osu.edu", phone: null, is_driver: false, can_drive_seats: null, onboarding_complete: false },
      { user_id: DRIVER, full_name: "Dana Driver", email: "dana@osu.edu", is_driver: true, can_drive_seats: 3, onboarding_complete: true },
    ],
    user_roles: [],
    members: [{ id: "m1", email: "ME@osu.edu", user_id: null, name: "Old name" }],
    sports: [
      { id: "s-bball", name: "Basketball", description: "Weekly practice", active: true, season: "Spring" },
      { id: "s-swim", name: "Swim", description: null, active: true, season: null },
    ],
    sport_enrollments: [],
    events: [
      { id: "e1", title: "Basketball practice", event_date: day(2), start_time: "18:00:00", end_time: "19:30:00", location: "RPAC", event_type: "practice", sport_id: "s-bball", description: null },
      { id: "e-old", title: "Last week's game", event_date: day(-7), start_time: null, end_time: null, location: null, event_type: null, sport_id: null, description: null },
    ],
    event_rsvps: [],
    pickup_locations: [{ id: "p1", name: "Ohio Union", address: "1739 N High St", active: true }],
    event_rides: [
      { id: "r1", event_id: "e1", driver_user_id: DRIVER, pickup_location_id: "p1", pickup_time: "17:30:00", seats_total: 2, notes: null, status: "open", created_at: "2026-12-20T00:00:00Z" },
    ],
    event_ride_passengers: [],
    announcements: [
      { id: "a1", author_id: DRIVER, sport_id: null, title: "Welcome back", body: "Practices start next week.", created_at: "2026-12-20T15:00:00Z" },
    ],
    notifications: [],
    ...overrides,
  };
}

let fake: ReturnType<typeof createFakeSupabase>;

function setup(db: FakeDb, path = "/app") {
  fake = createFakeSupabase(db, { userId: ME, email: "me@osu.edu" });
  holder.supabase = fake.supabase;
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Toaster />
      <Routes>
        <Route path="/auth" element={<h1>Sign-in screen</h1>} />
        <Route path="/app" element={<MemberLayout />}>
          <Route index element={<MemberHome />} />
          <Route path="schedule" element={<MemberSchedule />} />
          <Route path="sports" element={<MemberSports />} />
          <Route path="rides" element={<MemberRides />} />
          <Route path="messages" element={<MemberMessages />} />
          <Route path="profile" element={<MemberProfile />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

function onboarded(db: FakeDb) {
  db.profiles[0] = { ...db.profiles[0], full_name: "Jordan Member", onboarding_complete: true };
  return db;
}

const nav = (name: string) => fireEvent.click(screen.getByRole("link", { name }));

beforeEach(() => {
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(cleanup);

describe("member app flows", () => {
  it("unlocks every tab right after a new member finishes their profile", async () => {
    setup(seed());
    expect(await screen.findByText("Welcome to SOOSU")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Complete profile" }));
    const name = await screen.findByLabelText(/Full name/);
    fireEvent.change(name, { target: { value: "Jordan Member" } });
    fireEvent.click(screen.getByRole("button", { name: /Finish setup/ }));
    expect(await screen.findByText("Profile saved")).toBeTruthy();

    expect(fake.db.profiles[0].onboarding_complete).toBe(true);
    expect(fake.db.members[0].user_id).toBe(ME);

    nav("Schedule");
    expect(await screen.findByRole("heading", { name: "Schedule" })).toBeTruthy();
    expect(screen.queryByText("Welcome to SOOSU")).toBeNull();
    nav("Home");
    expect(await screen.findByRole("heading", { name: /Hey, Jordan/ })).toBeTruthy();
  });

  it("keeps the gate up until the profile is finished", async () => {
    setup(seed(), "/app/rides");
    expect(await screen.findByText("Welcome to SOOSU")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Rides" })).toBeNull();
  });

  it("sends a signed-out visitor to sign in", async () => {
    const db = seed();
    fake = createFakeSupabase(db, { userId: ME, email: "me@osu.edu" });
    await fake.supabase.auth.signOut();
    holder.supabase = fake.supabase;
    render(
      <MemoryRouter initialEntries={["/app"]}>
        <Routes>
          <Route path="/auth" element={<h1>Sign-in screen</h1>} />
          <Route path="/app" element={<MemberLayout />}>
            <Route index element={<MemberHome />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText("Sign-in screen")).toBeTruthy();
  });

  it("shows upcoming events and saves an RSVP", async () => {
    setup(onboarded(seed()), "/app/schedule");
    const article = await screen.findByRole("article", { name: "Basketball practice" });
    expect(screen.queryByText("Last week's game")).toBeNull();
    fireEvent.click(within(article).getByRole("button", { name: "Going" }));
    expect(await screen.findByText("RSVP saved: Going")).toBeTruthy();
    expect(fake.db.event_rsvps).toEqual([expect.objectContaining({ event_id: "e1", user_id: ME, status: "going" })]);
    await waitFor(() =>
      expect(within(article).getByRole("button", { name: "Going" }).getAttribute("aria-pressed")).toBe("true"),
    );

    fireEvent.click(within(article).getByRole("button", { name: "Maybe" }));
    await waitFor(() => expect(fake.db.event_rsvps[0].status).toBe("maybe"));
    expect(fake.db.event_rsvps).toHaveLength(1);
  });

  it("enrolls in and leaves a sport", async () => {
    setup(onboarded(seed()), "/app/sports");
    fireEvent.click(await screen.findByRole("button", { name: "Enroll in Basketball" }));
    expect(await screen.findByText("You're enrolled in Basketball")).toBeTruthy();
    expect(fake.db.sport_enrollments).toEqual([expect.objectContaining({ user_id: ME, sport_id: "s-bball" })]);

    fireEvent.click(await screen.findByRole("button", { name: "Leave Basketball" }));
    expect(await screen.findByText("You left Basketball")).toBeTruthy();
    expect(fake.db.sport_enrollments).toHaveLength(0);
  });

  it("joins and leaves a ride, and Home shows the next pickup", async () => {
    setup(onboarded(seed()), "/app/rides");
    fireEvent.click(await screen.findByRole("button", { name: "Join the ride to Basketball practice" }));
    expect(await screen.findByText("You're on this ride")).toBeTruthy();
    expect(fake.db.event_ride_passengers).toEqual([expect.objectContaining({ ride_id: "r1", user_id: ME })]);

    nav("Home");
    expect(await screen.findByText(/Dana Driver/)).toBeTruthy();
    expect(screen.getByText(/Ohio Union/)).toBeTruthy();

    nav("Rides");
    fireEvent.click(await screen.findByRole("button", { name: "Leave the ride to Basketball practice" }));
    expect(await screen.findByText("Left ride")).toBeTruthy();
    expect(fake.db.event_ride_passengers).toHaveLength(0);
  });

  it("won't let a member join a full ride", async () => {
    const db = onboarded(seed());
    db.event_ride_passengers = [
      { id: "x1", ride_id: "r1", user_id: "a", status: "confirmed" },
      { id: "x2", ride_id: "r1", user_id: "b", status: "confirmed" },
    ];
    setup(db, "/app/rides");
    const full = await screen.findByRole("button", { name: "Ride to Basketball practice is full" });
    expect((full as HTMLButtonElement).disabled).toBe(true);
  });

  it("lets a driver cancel their own ride", async () => {
    const db = onboarded(seed());
    db.event_rides[0].driver_user_id = ME;
    setup(db, "/app/rides");
    fireEvent.click(await screen.findByRole("button", { name: "Cancel your ride to Basketball practice" }));
    expect(await screen.findByText("Ride cancelled")).toBeTruthy();
    expect(fake.db.event_rides[0].status).toBe("cancelled");
  });

  it("lists announcements", async () => {
    setup(onboarded(seed()), "/app/messages");
    expect(await screen.findByText("Welcome back")).toBeTruthy();
    expect(screen.getByText("Practices start next week.")).toBeTruthy();
    expect(screen.getByText("Club-wide")).toBeTruthy();
  });

  it("signs out", async () => {
    setup(onboarded(seed()));
    await screen.findByRole("heading", { name: /Hey, Jordan/ });
    fireEvent.click(screen.getByRole("button", { name: /Sign out/ }));
    expect(await screen.findByText("Sign-in screen")).toBeTruthy();
  });
});
