import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";

const { rpc, toast, rides, blocks } = vi.hoisted(() => ({
  rpc: vi.fn(),
  toast: vi.fn(),
  rides: [] as Record<string, unknown>[],
  blocks: [] as { user_id: string; full_name: string }[],
}));

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/lib/memberQueries", async () => {
  const memberKeys = { rides: ["rides"], blocks: (id: string) => ["blocks", id] };
  return {
    memberKeys,
    upcomingRidesQuery: () => ({ queryKey: memberKeys.rides, queryFn: async () => [...rides] }),
    upcomingEventsQuery: () => ({ queryKey: ["events"], queryFn: async () => [] }),
    pickupLocationsQuery: () => ({ queryKey: ["pickups"], queryFn: async () => [] }),
    myBlocksQuery: (id: string) => ({ queryKey: memberKeys.blocks(id), queryFn: async () => [...blocks] }),
  };
});
// Radix Select needs layout APIs jsdom lacks, so use a plain <select>.
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: React.ReactNode }) => (
    <select aria-label="Reason" value={value} onChange={(e) => onValueChange(e.target.value)}>
      <option value="" />
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => <option value={value}>{children}</option>,
}));

import BlockedMembers from "@/components/app/BlockedMembers";
import MemberRides from "./MemberRides";

const ride = (id: string, driver: string, name: string) => ({
  id,
  event_id: "e1",
  driver_user_id: driver,
  pickup_time: null,
  seats_total: 4,
  notes: "Meet out front",
  status: "open",
  events: { id: "e1", title: "Basketball", event_date: "2099-01-05", start_time: null },
  pickup_locations: null,
  event_ride_passengers: [],
  driverName: name,
});

function show(page: React.ReactNode) {
  const session = { user: { id: "me" }, profile: { can_drive_seats: 4 }, refreshProfile: vi.fn() };
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <Routes>
          <Route element={<Outlet context={session} />}>
            <Route index element={page} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  rides.length = 0;
  blocks.length = 0;
  rpc.mockReset().mockResolvedValue({ error: null });
  toast.mockReset();
  vi.stubGlobal("confirm", vi.fn(() => true));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Report or block", () => {
  it("is offered on other members' rides and not on your own", async () => {
    rides.push(ride("r1", "dee", "Dee Driver"), ride("r2", "me", "Me"));
    show(<MemberRides />);
    expect(await screen.findAllByRole("button", { name: /Report or block/ })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Report or block Dee Driver, ride to Basketball" })).toBeTruthy();
  });

  it("needs a reason, then sends the report and closes", async () => {
    rides.push(ride("r1", "dee", "Dee Driver"));
    show(<MemberRides />);
    fireEvent.click(await screen.findByRole("button", { name: /Report or block/ }));
    fireEvent.click(screen.getByRole("button", { name: "Send report to officers" }));
    expect(rpc).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole("combobox", { name: "Reason" }), { target: { value: "offensive" } });
    fireEvent.change(screen.getByLabelText("Details (optional)"), { target: { value: " rude note " } });
    fireEvent.click(screen.getByRole("button", { name: "Send report to officers" }));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith("report_ride", { _ride_id: "r1", _reason: "offensive", _details: "rude note" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(toast).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Report sent" }));
  });

  it("blocks the driver and refreshes the list so their ride is gone", async () => {
    rides.push(ride("r1", "dee", "Dee Driver"));
    rpc.mockImplementation(async () => {
      rides.length = 0; // The database stops returning a blocked driver's rides.
      return { error: null };
    });
    show(<MemberRides />);
    fireEvent.click(await screen.findByRole("button", { name: /Report or block/ }));
    fireEvent.click(screen.getByRole("button", { name: "Block Dee Driver" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("block_member", { _user_id: "dee" }));
    expect(await screen.findByText("No rides posted for upcoming events yet.")).toBeTruthy();
  });

  it("does nothing when the person backs out of blocking", async () => {
    vi.stubGlobal("confirm", vi.fn(() => false));
    rides.push(ride("r1", "dee", "Dee Driver"));
    show(<MemberRides />);
    fireEvent.click(await screen.findByRole("button", { name: /Report or block/ }));
    fireEvent.click(screen.getByRole("button", { name: "Block Dee Driver" }));
    expect(rpc).not.toHaveBeenCalled();
  });

  it("lists blocked members with a way to undo", async () => {
    blocks.push({ user_id: "dee", full_name: "Dee Driver" });
    show(<BlockedMembers />);
    expect(await screen.findByRole("button", { name: "Unblock Dee Driver" })).toBeTruthy();
  });
});
