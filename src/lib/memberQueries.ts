import { format } from "date-fns";
import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import type { RsvpStatus } from "@/lib/member";

/**
 * Every read the member app makes, in one place. Queries are shared between
 * screens through React Query, so Home, Schedule and Rides reuse each other's
 * results. Failures throw, so screens can show an error instead of an empty list.
 */

export type MemberEvent = Pick<
  Tables<"events">,
  "id" | "title" | "description" | "event_date" | "start_time" | "end_time" | "location" | "event_type" | "sport_id"
> & { sports: { name: string } | null };

export type RidePassenger = Pick<Tables<"event_ride_passengers">, "user_id" | "status">;

export type MemberRide = Pick<
  Tables<"event_rides">,
  "id" | "event_id" | "driver_user_id" | "pickup_time" | "seats_total" | "notes" | "status"
> & {
  events: Pick<Tables<"events">, "id" | "title" | "event_date" | "start_time">;
  pickup_locations: Pick<Tables<"pickup_locations">, "id" | "name" | "address"> | null;
  event_ride_passengers: RidePassenger[];
  driverName: string | null;
};

/** Supabase returns errors instead of throwing; React Query needs them thrown. */
async function read<T>(request: PromiseLike<{ data: T; error: unknown }>): Promise<NonNullable<T>> {
  const { data, error } = await request;
  if (error) throw error;
  return data as NonNullable<T>;
}

const today = () => format(new Date(), "yyyy-MM-dd");

export const memberKeys = {
  events: ["member", "events"] as const,
  rides: ["member", "rides"] as const,
  rsvps: (userId: string) => ["member", "rsvps", userId] as const,
  enrollments: (userId: string) => ["member", "enrollments", userId] as const,
  announcements: (userId: string) => ["member", "announcements", userId] as const,
  blocks: (userId: string) => ["member", "blocks", userId] as const,
  notifications: (userId: string) => ["notifications", userId] as const,
};

export const upcomingEventsQuery = () =>
  queryOptions({
    queryKey: memberKeys.events,
    queryFn: async () =>
      (await read(
        supabase
          .from("events")
          .select("id, title, description, event_date, start_time, end_time, location, event_type, sport_id, sports(name)")
          .gte("event_date", today())
          .order("event_date")
          .order("start_time"),
      )) as MemberEvent[],
  });

export const activeSportsQuery = () =>
  queryOptions({
    queryKey: ["member", "sports"],
    staleTime: 10 * 60_000,
    queryFn: () =>
      read(supabase.from("sports").select("id, name, description, season").eq("active", true).order("name")),
  });

export const pickupLocationsQuery = () =>
  queryOptions({
    queryKey: ["member", "pickups"],
    staleTime: 10 * 60_000,
    queryFn: () => read(supabase.from("pickup_locations").select("id, name").eq("active", true).order("name")),
  });

export const enrollmentsQuery = (userId: string) =>
  queryOptions({
    queryKey: memberKeys.enrollments(userId),
    queryFn: async () => {
      const rows = await read(
        supabase.from("sport_enrollments").select("sport_id, sports(name)").eq("user_id", userId),
      );
      return rows.map((r) => ({ sportId: r.sport_id, name: r.sports?.name ?? null }));
    },
  });

export const rsvpsQuery = (userId: string) =>
  queryOptions({
    queryKey: memberKeys.rsvps(userId),
    queryFn: async () => {
      const rows = await read(supabase.from("event_rsvps").select("event_id, status").eq("user_id", userId));
      return Object.fromEntries(rows.map((r) => [r.event_id, r.status as RsvpStatus])) as Record<string, RsvpStatus>;
    },
  });

/**
 * Upcoming rides with their event, pickup spot and passengers in one request.
 * Filtering in the database matters: reading every passenger ever saved would
 * hit Supabase's 1,000-row limit and quietly show wrong seat counts.
 */
export const upcomingRidesQuery = () =>
  queryOptions({
    queryKey: memberKeys.rides,
    staleTime: 20_000,
    queryFn: async () => {
      const rides = (await read(
        supabase
          .from("event_rides")
          .select(
            "id, event_id, driver_user_id, pickup_time, seats_total, notes, status, " +
              "events!inner(id, title, event_date, start_time), " +
              "pickup_locations(id, name, address), " +
              "event_ride_passengers(user_id, status)",
          )
          .neq("status", "cancelled")
          .gte("events.event_date", today())
          .order("created_at", { ascending: false }),
      )) as unknown as Omit<MemberRide, "driverName">[];

      const driverIds = [...new Set(rides.map((r) => r.driver_user_id))];
      const names = driverIds.length ? await read(supabase.rpc("get_driver_names", { _user_ids: driverIds })) : [];
      const nameById = new Map(names.map((n) => [n.user_id, n.full_name]));

      return rides.map(
        (r): MemberRide => ({
          ...r,
          event_ride_passengers: r.event_ride_passengers.filter((p) => p.status !== "cancelled"),
          driverName: nameById.get(r.driver_user_id) || null,
        }),
      );
    },
  });

export const announcementsQuery = (userId: string) =>
  queryOptions({
    queryKey: memberKeys.announcements(userId),
    queryFn: () =>
      read(
        supabase
          .from("announcements")
          .select("id, title, body, created_at, sports(name)")
          .order("created_at", { ascending: false })
          .limit(50),
      ),
  });

export const announcementCountQuery = (userId: string) =>
  queryOptions({
    queryKey: [...memberKeys.announcements(userId), "count"],
    queryFn: async () => {
      const { count, error } = await supabase.from("announcements").select("id", { count: "exact", head: true });
      if (error) throw error;
      return count ?? 0;
    },
  });

export const myBlocksQuery = (userId: string) =>
  queryOptions({
    queryKey: memberKeys.blocks(userId),
    queryFn: () => read(supabase.rpc("get_my_blocks")),
  });
