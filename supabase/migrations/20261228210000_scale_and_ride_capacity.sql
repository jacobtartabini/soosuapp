-- Get the member app ready for 200+ people online at once.
--
-- 1. Ride seats are now enforced by the database. The app checked for a free
--    seat before saving, so two people tapping "Join ride" at the same moment
--    could both take the last one.
-- 2. Row-level security checks run once per query instead of once per row.
--    See https://supabase.com/docs/guides/database/postgres/row-level-security#call-functions-with-select
--    Who can see or change what stays exactly the same.
-- 3. Indexes for lookups that had none.

-- ---------------------------------------------------------------------------
-- 1. Ride capacity
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_ride_capacity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ride_seats integer;
  ride_status text;
  taken integer;
BEGIN
  IF NEW.status = 'cancelled' THEN
    RETURN NEW;
  END IF;

  -- Already holding a seat on this ride, so nothing new is being taken.
  IF TG_OP = 'UPDATE' AND OLD.ride_id = NEW.ride_id AND OLD.status <> 'cancelled' THEN
    RETURN NEW;
  END IF;

  -- Lock the ride so people joining it at the same time go one after another.
  SELECT seats_total, status INTO ride_seats, ride_status
  FROM public.event_rides
  WHERE id = NEW.ride_id
  FOR NO KEY UPDATE;

  IF NOT FOUND THEN
    RETURN NEW; -- The foreign key reports this one.
  END IF;

  IF ride_status = 'cancelled' THEN
    RAISE EXCEPTION 'ride_cancelled' USING HINT = 'This ride was cancelled.';
  END IF;

  SELECT count(*) INTO taken
  FROM public.event_ride_passengers
  WHERE ride_id = NEW.ride_id
    AND status <> 'cancelled'
    AND user_id <> NEW.user_id;

  IF taken >= ride_seats THEN
    RAISE EXCEPTION 'ride_full' USING HINT = 'No seats left on this ride.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.enforce_ride_capacity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_enforce_ride_capacity ON public.event_ride_passengers;
CREATE TRIGGER trg_enforce_ride_capacity
  BEFORE INSERT OR UPDATE ON public.event_ride_passengers
  FOR EACH ROW EXECUTE FUNCTION public.enforce_ride_capacity();

-- ---------------------------------------------------------------------------
-- 2. Row-level security: evaluate the caller once per query
-- ---------------------------------------------------------------------------
ALTER POLICY "Users can view their own roles" ON public.user_roles
  USING (user_id = (SELECT auth.uid()));
ALTER POLICY "Admins can view all roles" ON public.user_roles
  USING ((SELECT public.has_role(auth.uid(), 'admin'::app_role)));

ALTER POLICY "Users view own profile" ON public.profiles
  USING (user_id = (SELECT auth.uid()));
ALTER POLICY "Roster managers view profiles" ON public.profiles
  USING ((SELECT public.has_roster_permission(auth.uid())));

ALTER POLICY "Roster managers view members" ON public.members
  USING ((SELECT public.has_roster_permission(auth.uid())));
ALTER POLICY "Members can view their own record by email" ON public.members
  USING (lower(email) = (SELECT lower(auth.jwt() ->> 'email')));

ALTER POLICY "Anyone views active sports" ON public.sports
  USING (active = true OR (SELECT public.has_roster_permission(auth.uid())));

ALTER POLICY "Users view own enrollments" ON public.sport_enrollments
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.has_roster_permission(auth.uid())));

ALTER POLICY "Users view relevant RSVPs" ON public.event_rsvps
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.has_roster_permission(auth.uid())));

ALTER POLICY "Authenticated view active pickups" ON public.pickup_locations
  USING (active = true OR (SELECT public.has_roster_permission(auth.uid())));

ALTER POLICY "Members view announcements" ON public.announcements
  USING (
    sport_id IS NULL
    OR (SELECT public.has_roster_permission(auth.uid()))
    OR sport_id IN (
      SELECT se.sport_id FROM public.sport_enrollments se
      WHERE se.user_id = (SELECT auth.uid())
    )
  );

ALTER POLICY "Users view own notifications" ON public.notifications
  USING (user_id = (SELECT auth.uid()));
ALTER POLICY "Users update own notifications" ON public.notifications
  USING (user_id = (SELECT auth.uid()));
-- Announcements insert one row per member in a single statement.
ALTER POLICY "Officers create notifications" ON public.notifications
  WITH CHECK (
    (SELECT public.has_finance_permission(auth.uid()))
    OR (SELECT public.has_roster_permission(auth.uid()))
    OR (SELECT public.has_role(auth.uid(), 'admin'::app_role))
  );

-- ---------------------------------------------------------------------------
-- 3. Indexes
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_events_date ON public.events(event_date);
CREATE INDEX IF NOT EXISTS idx_events_sport ON public.events(sport_id);
CREATE INDEX IF NOT EXISTS idx_sport_enrollments_sport ON public.sport_enrollments(sport_id);
