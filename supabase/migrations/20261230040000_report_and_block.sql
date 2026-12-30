-- Reporting, blocking and removal for content members write (App Store guideline 1.2).
--
-- Members write two things other members see: the note on a ride, and their name.
-- This adds:
--   1. A word filter on both.
--   2. report_ride(): any member can report a ride; roster officers are notified.
--   3. block_member(): the blocked person's rides disappear for whoever blocked
--      them, and the two can no longer share a ride.
--   4. member_suspensions: officers can remove a person from the member portal.
--   5. Deleting an account also deletes the person's club roster line (guideline 5.1.1(v)).
--
-- Run after 20261225193000 and 20261228210000.

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
CREATE TABLE public.content_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_id uuid REFERENCES public.event_rides(id) ON DELETE SET NULL,
  reporter_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reported_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (reason IN ('offensive', 'harassment', 'unsafe', 'spam', 'other')),
  details text CHECK (char_length(details) <= 500),
  -- What the ride said when it was reported, in case it is edited or removed later.
  ride_title text NOT NULL,
  ride_note text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);
-- One report per person per ride.
CREATE UNIQUE INDEX idx_content_reports_once ON public.content_reports(ride_id, reporter_id);
CREATE INDEX idx_content_reports_status ON public.content_reports(status, created_at DESC);

CREATE TABLE public.user_blocks (
  blocker_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
CREATE INDEX idx_user_blocks_blocked ON public.user_blocks(blocked_id);

CREATE TABLE public.member_suspensions (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_suspensions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.content_reports, public.user_blocks, public.member_suspensions FROM anon, authenticated;
GRANT SELECT, UPDATE ON public.content_reports TO authenticated;
GRANT SELECT, DELETE ON public.user_blocks TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.member_suspensions TO authenticated;

-- Reports are written only by report_ride(), and read and closed by roster officers.
CREATE POLICY "Roster managers view reports" ON public.content_reports
  FOR SELECT TO authenticated USING ((SELECT public.has_roster_permission(auth.uid())));
CREATE POLICY "Roster managers update reports" ON public.content_reports
  FOR UPDATE TO authenticated USING ((SELECT public.has_roster_permission(auth.uid())));

-- Blocks are written only by block_member(). Nobody can see who blocked them.
CREATE POLICY "Members view own blocks" ON public.user_blocks
  FOR SELECT TO authenticated USING (blocker_id = (SELECT auth.uid()));
CREATE POLICY "Members remove own blocks" ON public.user_blocks
  FOR DELETE TO authenticated USING (blocker_id = (SELECT auth.uid()));

CREATE POLICY "Members view own suspension" ON public.member_suspensions
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.has_roster_permission(auth.uid())));
-- Admins can't be suspended, so officers can't lock the club out of its own tools.
CREATE POLICY "Roster managers suspend members" ON public.member_suspensions
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.has_roster_permission(auth.uid()))
    AND user_id <> auth.uid()
    AND NOT public.has_role(user_id, 'admin'::app_role)
  );
CREATE POLICY "Roster managers lift suspensions" ON public.member_suspensions
  FOR DELETE TO authenticated
  USING ((SELECT public.has_roster_permission(auth.uid())) AND user_id <> (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.is_suspended(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.member_suspensions WHERE user_id = _user_id);
$$;
REVOKE EXECUTE ON FUNCTION public.is_suspended(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_suspended(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. Word filter
-- ---------------------------------------------------------------------------
-- Whole words only, so ordinary names and words that contain one still pass.
-- To add a word, replace this function with a longer list.
CREATE OR REPLACE FUNCTION public.has_blocked_words(_text text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT coalesce(_text, '') ~* (
    '\m(' ||
    '(mother)?fuck\w*|(bull)?shit\w*|bitch\w*|cunts?|assholes?|dickheads?|pussy|whores?|sluts?|' ||
    'porn\w*|rapists?|retard(s|ed)?|nigg(er|a)s?|fag(got)?s?|kikes?|chinks?|trann(y|ies)|' ||
    'kys|kill\s+your\s*self' ||
    ')\M'
  );
$$;

CREATE OR REPLACE FUNCTION public.check_ride_post()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'cancelled' THEN
    RETURN NEW; -- Never shown, and officers must be able to cancel any ride.
  END IF;
  IF public.is_suspended(NEW.driver_user_id) THEN
    RAISE EXCEPTION 'account_suspended';
  END IF;
  IF public.has_blocked_words(NEW.notes) THEN
    RAISE EXCEPTION 'blocked_words';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_check_ride_post
  BEFORE INSERT OR UPDATE ON public.event_rides
  FOR EACH ROW EXECUTE FUNCTION public.check_ride_post();

CREATE OR REPLACE FUNCTION public.check_profile_name()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.has_blocked_words(NEW.full_name) THEN
    -- Sign-up fills the name in by itself, so blank it there instead of failing the sign-up.
    IF TG_OP = 'INSERT' THEN
      NEW.full_name := '';
    ELSIF NEW.full_name IS DISTINCT FROM OLD.full_name THEN
      RAISE EXCEPTION 'blocked_words';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_check_profile_name
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.check_profile_name();

-- ---------------------------------------------------------------------------
-- 3. What a block or a suspension changes
-- ---------------------------------------------------------------------------
-- Restrictive: applies on top of "Authenticated view rides".
CREATE POLICY "Hide rides from blocked drivers" ON public.event_rides
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    NOT (SELECT public.is_suspended(auth.uid()))
    AND driver_user_id NOT IN (
      SELECT b.blocked_id FROM public.user_blocks b WHERE b.blocker_id = (SELECT auth.uid())
    )
  );

-- Runs before trg_enforce_ride_capacity (triggers fire in name order).
CREATE OR REPLACE FUNCTION public.check_ride_seat()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'cancelled' THEN
    RETURN NEW;
  END IF;
  IF public.is_suspended(NEW.user_id) THEN
    RAISE EXCEPTION 'account_suspended';
  END IF;
  -- The same answer whichever of the two did the blocking.
  IF EXISTS (
    SELECT 1
    FROM public.event_rides r
    JOIN public.user_blocks b
      ON (b.blocker_id = r.driver_user_id AND b.blocked_id = NEW.user_id)
      OR (b.blocker_id = NEW.user_id AND b.blocked_id = r.driver_user_id)
    WHERE r.id = NEW.ride_id
  ) THEN
    RAISE EXCEPTION 'ride_unavailable';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_check_ride_seat
  BEFORE INSERT OR UPDATE ON public.event_ride_passengers
  FOR EACH ROW EXECUTE FUNCTION public.check_ride_seat();

-- Tells people who lose their seat on an upcoming ride, so nobody is left waiting.
CREATE OR REPLACE FUNCTION public.notify_lost_seats(_ride_id uuid, _only_user uuid DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.notifications (user_id, title, body, link, category)
  SELECT p.user_id,
         'Your ride to ' || e.title || ' is no longer available',
         'Please pick another ride for ' || to_char(e.event_date, 'FMMonth FMDD') || '.',
         '/app/rides',
         'ride'
  FROM public.event_ride_passengers p
  JOIN public.event_rides r ON r.id = p.ride_id
  JOIN public.events e ON e.id = r.event_id
  WHERE p.ride_id = _ride_id
    AND p.status <> 'cancelled'
    AND r.status <> 'cancelled'
    AND e.event_date >= current_date
    AND (_only_user IS NULL OR p.user_id = _only_user);
$$;

-- Officers: take a ride down.
CREATE OR REPLACE FUNCTION public.remove_ride(_ride_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_roster_permission(auth.uid()) THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  PERFORM public.notify_lost_seats(_ride_id);
  DELETE FROM public.event_rides WHERE id = _ride_id;
END;
$$;

-- Suspending someone also takes down their upcoming rides and seats.
CREATE OR REPLACE FUNCTION public.apply_suspension()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _ride uuid;
BEGIN
  FOR _ride IN
    SELECT r.id FROM public.event_rides r JOIN public.events e ON e.id = r.event_id
    WHERE r.driver_user_id = NEW.user_id AND r.status <> 'cancelled' AND e.event_date >= current_date
  LOOP
    PERFORM public.notify_lost_seats(_ride);
    UPDATE public.event_rides SET status = 'cancelled' WHERE id = _ride;
  END LOOP;
  DELETE FROM public.event_ride_passengers p
  USING public.event_rides r, public.events e
  WHERE p.user_id = NEW.user_id AND r.id = p.ride_id AND e.id = r.event_id AND e.event_date >= current_date;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_apply_suspension
  AFTER INSERT ON public.member_suspensions
  FOR EACH ROW EXECUTE FUNCTION public.apply_suspension();

-- ---------------------------------------------------------------------------
-- 4. What members call
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.report_ride(_ride_id uuid, _reason text, _details text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _ride record;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  SELECT r.driver_user_id, r.notes, e.title INTO _ride
  FROM public.event_rides r JOIN public.events e ON e.id = r.event_id
  WHERE r.id = _ride_id AND r.status <> 'cancelled';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ride_unavailable';
  END IF;
  IF _ride.driver_user_id = auth.uid() THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;

  INSERT INTO public.content_reports (ride_id, reporter_id, reported_user_id, reason, details, ride_title, ride_note)
  VALUES (_ride_id, auth.uid(), _ride.driver_user_id, _reason,
          nullif(left(trim(_details), 500), ''), _ride.title, _ride.notes)
  ON CONFLICT (ride_id, reporter_id) DO NOTHING;

  IF FOUND THEN
    INSERT INTO public.notifications (user_id, title, body, link, category)
    SELECT o.user_id, 'New member report', 'A ride to ' || _ride.title || ' was reported. Review it in Reports.', '/admin', 'report'
    FROM (
      SELECT user_id FROM public.user_roles WHERE role = 'admin'
      UNION
      SELECT uep.user_id FROM public.user_exec_positions uep
      JOIN public.exec_positions ep ON ep.id = uep.position_id
      WHERE ep.can_manage_roster
    ) o
    WHERE o.user_id <> _ride.driver_user_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.block_member(_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _ride uuid;
BEGIN
  IF auth.uid() IS NULL OR _user_id = auth.uid() THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  INSERT INTO public.user_blocks (blocker_id, blocked_id) VALUES (auth.uid(), _user_id)
  ON CONFLICT DO NOTHING;

  -- Give up any seat on their upcoming rides, and free any seat they hold on mine.
  DELETE FROM public.event_ride_passengers p
  USING public.event_rides r, public.events e
  WHERE p.user_id = auth.uid() AND r.id = p.ride_id AND r.driver_user_id = _user_id
    AND e.id = r.event_id AND e.event_date >= current_date;

  FOR _ride IN
    SELECT r.id FROM public.event_rides r
    JOIN public.events e ON e.id = r.event_id
    JOIN public.event_ride_passengers p ON p.ride_id = r.id AND p.user_id = _user_id
    WHERE r.driver_user_id = auth.uid() AND e.event_date >= current_date
  LOOP
    PERFORM public.notify_lost_seats(_ride, _user_id);
    DELETE FROM public.event_ride_passengers WHERE ride_id = _ride AND user_id = _user_id;
  END LOOP;
END;
$$;

-- Names for the "Blocked members" list. Members can't read each other's profiles.
CREATE OR REPLACE FUNCTION public.get_my_blocks()
RETURNS TABLE (user_id uuid, full_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT b.blocked_id, p.full_name
  FROM public.user_blocks b LEFT JOIN public.profiles p ON p.user_id = b.blocked_id
  WHERE b.blocker_id = auth.uid()
  ORDER BY b.created_at DESC;
$$;

REVOKE EXECUTE ON FUNCTION public.has_blocked_words(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.check_ride_post() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.check_profile_name() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.check_ride_seat() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.apply_suspension() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.notify_lost_seats(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.remove_ride(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.report_ride(uuid, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.block_member(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_my_blocks() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_ride(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.report_ride(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.block_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_blocks() TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. Deleting an account deletes the roster line too
-- ---------------------------------------------------------------------------
-- It used to stay behind with the person's name and email. Only lines linked to
-- an account are affected; people officers added by hand are untouched.
ALTER TABLE public.members DROP CONSTRAINT members_user_id_fkey;
ALTER TABLE public.members ADD CONSTRAINT members_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
