import { useMemo } from "react";
import { Link } from "react-router-dom";
import { Calendar, Car, MapPin, Clock, Trophy, MessageSquare } from "lucide-react";
import { format, parseISO } from "date-fns";
import { useQuery } from "@tanstack/react-query";
import { useMember } from "@/hooks/useMemberSession";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import LoadingState from "@/components/app/LoadingState";
import LoadError from "@/components/app/LoadError";
import { firstName, formatTime, pickNextRide, pluralize } from "@/lib/member";
import {
  announcementCountQuery,
  enrollmentsQuery,
  upcomingEventsQuery,
  upcomingRidesQuery,
} from "@/lib/memberQueries";


export default function MemberHome() {
  const { user, profile } = useMember();
  const userId = user!.id;
  const eventsQuery = useQuery(upcomingEventsQuery());
  const enrollments = useQuery(enrollmentsQuery(userId));
  const ridesQuery = useQuery(upcomingRidesQuery());
  const announcements = useQuery(announcementCountQuery(userId));

  const events = (eventsQuery.data ?? []).slice(0, 5);
  const sports = (enrollments.data ?? []).map((e) => e.name).filter((n): n is string => !!n);
  const announcementCount = announcements.data ?? 0;

  const nextRide = useMemo(() => {
    const mine = (ridesQuery.data ?? []).filter(
      (r) => r.driver_user_id === userId || r.event_ride_passengers.some((p) => p.user_id === userId),
    );
    return pickNextRide(
      mine.map((r) => ({
        id: r.id,
        pickup_time: r.pickup_time,
        event_title: r.events.title,
        event_date: r.events.event_date,
        location_name: r.pickup_locations?.name ?? null,
        driver_name: r.driverName,
      })),
    );
  }, [ridesQuery.data, userId]);

  const all = [eventsQuery, enrollments, ridesQuery, announcements];
  if (all.some((q) => q.isPending && !q.isError)) {
    return <LoadingState label="Loading your home screen" className="py-16" />;
  }
  if (all.some((q) => q.isError && q.data === undefined)) {
    return (
      <LoadError what="your home screen" onRetry={() => all.forEach((q) => q.isError && q.refetch())} />
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold">
          Hey{profile?.full_name ? `, ${firstName(profile.full_name)}` : ""}
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Your practices, rides, and club updates in one place.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <section aria-labelledby="home-sports" className="bg-background border border-border rounded-lg p-4 space-y-3">
          <h2 id="home-sports" className="flex items-center gap-2 text-sm font-medium font-montserrat tracking-normal">
            <Trophy aria-hidden="true" className="h-4 w-4 text-primary" /> My sports
          </h2>
          {sports.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              You haven&apos;t enrolled yet.{" "}
              <Link to="/app/sports" className="text-primary underline inline-flex items-center min-h-11">Browse sports</Link>
            </p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {sports.map((s) => (
                <li key={s}>
                  <Badge variant="secondary">{s}</Badge>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="home-ride" className="bg-background border border-border rounded-lg p-4 space-y-3">
          <h2 id="home-ride" className="flex items-center gap-2 text-sm font-medium font-montserrat tracking-normal">
            <Car aria-hidden="true" className="h-4 w-4 text-primary" /> Your next pickup
          </h2>
          {!nextRide ? (
            <p className="text-sm text-muted-foreground">
              No rides yet.{" "}
              <Link to="/app/rides" className="text-primary underline inline-flex items-center min-h-11">Find a ride</Link>
            </p>
          ) : (
            <div className="space-y-1 text-sm">
              <p className="font-medium">{nextRide.event_title}</p>
              <p className="text-muted-foreground flex flex-wrap items-center gap-1">
                <Calendar aria-hidden="true" className="h-3.5 w-3.5" />
                {format(parseISO(nextRide.event_date), "EEEE, MMMM d")}
                {formatTime(nextRide.pickup_time) && (
                  <>
                    <Clock aria-hidden="true" className="h-3.5 w-3.5 ml-2" />
                    <span>
                      <span className="sr-only">Pickup at </span>
                      {formatTime(nextRide.pickup_time)}
                    </span>
                  </>
                )}
              </p>
              {nextRide.location_name && (
                <p className="text-muted-foreground flex items-center gap-1">
                  <MapPin aria-hidden="true" className="h-3.5 w-3.5" />
                  <span className="sr-only">Pickup spot: </span>
                  {nextRide.location_name}
                </p>
              )}
              {nextRide.driver_name && (
                <p className="text-muted-foreground">Driver: {nextRide.driver_name}</p>
              )}
            </div>
          )}
        </section>
      </div>

      <section aria-labelledby="home-events" className="bg-background border border-border rounded-lg p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 id="home-events" className="text-sm font-medium flex items-center gap-2">
            <Calendar aria-hidden="true" className="h-4 w-4 text-primary" /> Upcoming events
          </h2>
          <Button asChild variant="ghost" size="sm" className="min-h-11">
            <Link to="/app/schedule">View schedule</Link>
          </Button>
        </div>
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">No upcoming events posted yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {events.map((e) => (
              <li key={e.id} className="py-3 flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">{e.title}</p>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    {format(parseISO(e.event_date), "EEEE, MMMM d")}
                    {formatTime(e.start_time) ? `, ${formatTime(e.start_time)}` : ""}
                    {e.location ? `, ${e.location}` : ""}
                  </p>
                </div>
                {e.event_type && <Badge variant="outline" className="shrink-0 text-xs">{e.event_type}</Badge>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="bg-background border border-border rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm">
          <MessageSquare aria-hidden="true" className="h-4 w-4 text-primary" />
          <span>
            {announcementCount === 0
              ? "No announcements yet"
              : pluralize(announcementCount, "club announcement")}
          </span>
        </p>
        <Button asChild variant="outline" size="sm" className="min-h-11">
          <Link to="/app/messages">Open messages</Link>
        </Button>
      </div>
    </div>
  );
}
