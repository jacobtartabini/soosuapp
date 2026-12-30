import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Car, Clock, Flag, Loader2, MapPin, Plus, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useMember } from "@/hooks/useMemberSession";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import LoadingState from "@/components/app/LoadingState";
import LoadError from "@/components/app/LoadError";
import ReportRideDialog from "@/components/app/ReportRideDialog";
import {
  memberKeys,
  pickupLocationsQuery,
  upcomingEventsQuery,
  upcomingRidesQuery,
  type MemberRide,
} from "@/lib/memberQueries";
import { formatTime, isRideFullError, parseSeats, pluralize, seatsLeft as countSeatsLeft, seatsTaken as countSeatsTaken } from "@/lib/member";
import { RIDE_NOTE_MAX, safetyMessage } from "@/lib/safety";

export default function MemberRides() {
  const { user, profile, refreshProfile } = useMember();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const ridesQuery = useQuery(upcomingRidesQuery());
  const events = useQuery(upcomingEventsQuery()).data ?? [];
  const pickups = useQuery(pickupLocationsQuery()).data ?? [];
  const [busyRideId, setBusyRideId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [reporting, setReporting] = useState<MemberRide | null>(null);
  const [form, setForm] = useState({
    event_id: "",
    pickup_location_id: "",
    pickup_time: "",
    seats_total: "4",
    notes: "",
  });
  const [saving, setSaving] = useState(false);

  const reloadRides = () => queryClient.invalidateQueries({ queryKey: memberKeys.rides });

  const createRide = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!form.event_id) {
      toast({ title: "Pick an event", variant: "destructive" });
      return;
    }
    setSaving(true);
    const seats = parseSeats(form.seats_total);
    const { error } = await supabase.from("event_rides").insert({
      event_id: form.event_id,
      driver_user_id: user.id,
      pickup_location_id: form.pickup_location_id || null,
      pickup_time: form.pickup_time || null,
      seats_total: seats,
      notes: form.notes.trim() || null,
      status: "open",
    });
    setSaving(false);
    if (error) {
      toast({ title: "Could not create ride", description: safetyMessage(error), variant: "destructive" });
      return;
    }
    if (!profile?.is_driver) {
      await supabase.from("profiles").update({ is_driver: true, can_drive_seats: seats }).eq("user_id", user.id);
      await refreshProfile();
    }
    toast({ title: "Ride posted" });
    setDialogOpen(false);
    setForm({ event_id: "", pickup_location_id: "", pickup_time: "", seats_total: String(profile?.can_drive_seats || 4), notes: "" });
    void reloadRides();
  };

  const joinRide = async (ride: MemberRide) => {
    if (!user || busyRideId) return;
    setBusyRideId(ride.id);
    const { error } = await supabase.from("event_ride_passengers").upsert(
      { ride_id: ride.id, user_id: user.id, status: "confirmed" },
      { onConflict: "ride_id,user_id" }
    );
    if (isRideFullError(error)) {
      toast({
        title: "This ride just filled up",
        description: "Someone took the last seat. Please pick another ride.",
        variant: "destructive",
      });
    } else if (error) {
      toast({ title: "Could not join", description: safetyMessage(error), variant: "destructive" });
    } else {
      toast({ title: "You're on this ride" });
    }
    await reloadRides();
    setBusyRideId(null);
  };

  const leaveRide = async (ride: MemberRide) => {
    if (!user || busyRideId) return;
    setBusyRideId(ride.id);
    const { error } = await supabase
      .from("event_ride_passengers")
      .delete()
      .eq("ride_id", ride.id)
      .eq("user_id", user.id);
    if (error) toast({ title: "Could not leave", description: error.message, variant: "destructive" });
    else toast({ title: "Left ride" });
    await reloadRides();
    setBusyRideId(null);
  };

  const cancelRide = async (rideId: string) => {
    if (busyRideId || !confirm("Cancel this ride?")) return;
    setBusyRideId(rideId);
    const { error } = await supabase.from("event_rides").update({ status: "cancelled" }).eq("id", rideId);
    if (error) toast({ title: "Could not cancel", description: error.message, variant: "destructive" });
    else toast({ title: "Ride cancelled" });
    await reloadRides();
    setBusyRideId(null);
    // The card is gone, so put focus back on the page instead of losing it.
    document.getElementById("main-content")?.focus();
  };

  const rides = ridesQuery.data;
  if (!rides) {
    return ridesQuery.isError ? (
      <LoadError what="rides" onRetry={() => ridesQuery.refetch()} />
    ) : (
      <LoadingState label="Loading rides" className="py-16" />
    );
  }

  return (
    <div className="space-y-4 max-w-3xl">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-semibold">Rides</h1>
          <p className="text-sm text-muted-foreground">
            Offer a pickup or join a ride to practice.
          </p>
        </div>
        <Button
          size="sm"
          className="min-h-11"
          onClick={() => {
            setForm((f) => ({
              ...f,
              seats_total: String(profile?.can_drive_seats || 4),
            }));
            setDialogOpen(true);
          }}
        >
          <Plus aria-hidden="true" className="h-3.5 w-3.5 mr-1.5" /> Offer a ride
        </Button>
      </div>

      {rides.length === 0 ? (
        <div className="border border-dashed border-border rounded-lg p-10 text-center text-sm text-muted-foreground">
          No rides posted for upcoming events yet.
        </div>
      ) : (
        <ul className="space-y-3">
          {rides.map((ride) => {
            const seatsTaken = countSeatsTaken(ride.event_ride_passengers);
            const seatsLeft = countSeatsLeft(ride.seats_total, ride.event_ride_passengers);
            const eventTitle = ride.events.title;
            const pickupTime = formatTime(ride.pickup_time);
            const eventTime = formatTime(ride.events.start_time);
            const isDriver = user?.id === ride.driver_user_id;
            const isPassenger = ride.event_ride_passengers.some((p) => p.user_id === user?.id);
            const mine = isDriver || isPassenger;

            return (
              <li key={ride.id}>
                <article
                  aria-labelledby={`ride-${ride.id}`}
                  className={`bg-background border rounded-lg p-4 space-y-3 ${mine ? "border-primary/40" : "border-border"}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 id={`ride-${ride.id}`} className="font-medium text-base flex items-center gap-2 font-montserrat tracking-normal">
                        <Car aria-hidden="true" className="h-4 w-4 text-primary shrink-0" />
                        Ride to {eventTitle}
                        {mine && <Badge variant="secondary" className="ml-1">Your ride</Badge>}
                      </h2>
                      <p className="text-sm text-muted-foreground mt-1">
                        {format(parseISO(ride.events.event_date), "EEEE, MMMM d")}
                        {eventTime ? `, event starts ${eventTime}` : ""}
                      </p>
                    </div>
                    <Badge variant={seatsLeft === 0 ? "secondary" : "outline"} className="shrink-0">
                      {seatsLeft === 0 ? "Full" : `${pluralize(seatsLeft, "seat")} left`}
                    </Badge>
                  </div>

                  <div className="text-sm text-muted-foreground space-y-1">
                    <p>Driver: {ride.driverName || "Member"}{isDriver ? " (you)" : ""}</p>
                    {ride.pickup_locations && (
                      <p className="flex items-center gap-1">
                        <MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                        <span className="sr-only">Pickup spot: </span>
                        {ride.pickup_locations.name}
                        {ride.pickup_locations.address ? `, ${ride.pickup_locations.address}` : ""}
                      </p>
                    )}
                    {pickupTime && (
                      <p className="flex items-center gap-1">
                        <Clock aria-hidden="true" className="h-3.5 w-3.5 shrink-0" /> Pickup at {pickupTime}
                      </p>
                    )}
                    <p className="flex items-center gap-1">
                      <Users aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                      {seatsTaken} of {pluralize(ride.seats_total, "seat")} taken
                    </p>
                    {ride.notes && <p>{ride.notes}</p>}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {isDriver ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="min-h-11"
                        aria-disabled={busyRideId === ride.id}
                        aria-label={`Cancel ride to ${eventTitle}`}
                        onClick={() => cancelRide(ride.id)}
                      >
                        Cancel ride
                      </Button>
                    ) : isPassenger ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="min-h-11"
                        aria-disabled={busyRideId === ride.id}
                        aria-label={`Leave ride to ${eventTitle}`}
                        onClick={() => leaveRide(ride)}
                      >
                        Leave ride
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        className="min-h-11"
                        disabled={seatsLeft === 0}
                        aria-disabled={busyRideId === ride.id}
                        aria-label={seatsLeft === 0 ? `Ride full: ${eventTitle}` : `Join ride to ${eventTitle}`}
                        onClick={() => joinRide(ride)}
                      >
                        {seatsLeft === 0 ? "Ride full" : "Join ride"}
                      </Button>
                    )}
                    {!isDriver && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="min-h-11 text-muted-foreground"
                        aria-label={`Report or block ${ride.driverName || "this driver"}, ride to ${eventTitle}`}
                        onClick={() => setReporting(ride)}
                      >
                        <Flag aria-hidden="true" className="h-3.5 w-3.5 mr-1.5" /> Report or block
                      </Button>
                    )}
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      )}

      <ReportRideDialog ride={reporting} onClose={() => setReporting(null)} onBlocked={reloadRides} />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Offer a ride</DialogTitle>
          </DialogHeader>
          <form onSubmit={createRide} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="ride-event">Event</Label>
              <Select value={form.event_id} onValueChange={(v) => setForm({ ...form, event_id: v })}>
                <SelectTrigger id="ride-event" className="min-h-11">
                  <SelectValue placeholder="Select event" />
                </SelectTrigger>
                <SelectContent>
                  {events.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {format(parseISO(e.event_date), "MMM d")}: {e.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ride-pickup">Pickup location</Label>
              <Select
                value={form.pickup_location_id || "none"}
                onValueChange={(v) => setForm({ ...form, pickup_location_id: v === "none" ? "" : v })}
              >
                <SelectTrigger id="ride-pickup" className="min-h-11" aria-describedby={pickups.length === 0 ? "ride-pickup-help" : undefined}>
                  <SelectValue placeholder="Select location" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not specified</SelectItem>
                  {pickups.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {pickups.length === 0 && (
                <p id="ride-pickup-help" className="text-xs text-muted-foreground">
                  Officers can add pickup locations in the admin portal.
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="pickup-time">Pickup time</Label>
                <Input
                  id="pickup-time"
                  type="time"
                  className="min-h-11"
                  value={form.pickup_time}
                  onChange={(e) => setForm({ ...form, pickup_time: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="seats">Seats</Label>
                <Input
                  id="seats"
                  type="number"
                  inputMode="numeric"
                  className="min-h-11"
                  min={1}
                  max={12}
                  value={form.seats_total}
                  onChange={(e) => setForm({ ...form, seats_total: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="notes">Notes</Label>
              <Textarea
                id="notes"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Meet at the north entrance…"
                maxLength={RIDE_NOTE_MAX}
                aria-describedby="notes-help"
              />
              <p id="notes-help" className="text-xs text-muted-foreground">
                Members can see this. Officers remove offensive notes and can suspend the account.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" className="min-h-11" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="min-h-11" disabled={saving} aria-busy={saving || undefined}>
                {saving ? (
                  <>
                    <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                    <span className="sr-only">Posting ride</span>
                  </>
                ) : (
                  "Post ride"
                )}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
