import { useCallback, useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { queryClient } from "@/lib/queryClient";
import type { Tables } from "@/integrations/supabase/types";

export type Profile = Tables<"profiles">;

async function loadProfile(u: User): Promise<Profile> {
  const { data, error } = await supabase.from("profiles").select("*").eq("user_id", u.id).maybeSingle();
  // Stop here on a failed read. Treating it as "no profile yet" would write a
  // blank profile over the member's real one.
  if (error) throw error;
  if (data) return data;

  const fullName =
    (u.user_metadata?.full_name as string | undefined) ||
    (u.user_metadata?.name as string | undefined) ||
    u.email?.split("@")[0] ||
    "";

  const { data: created, error: createError } = await supabase
    .from("profiles")
    .upsert({ user_id: u.id, full_name: fullName, email: u.email ?? null }, { onConflict: "user_id" })
    .select("*")
    .single();
  if (createError) throw createError;
  return created;
}

async function loadPortalAccess(userId: string): Promise<boolean> {
  const [{ data: role }, { data: perms }] = await Promise.all([
    supabase.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin").maybeSingle(),
    supabase.rpc("get_my_exec_permissions"),
  ]);
  const p = perms?.[0];
  return !!role || !!p?.has_position || !!p?.can_manage_finance;
}

async function loadSuspended(userId: string): Promise<boolean> {
  const { data } = await supabase.from("member_suspensions").select("user_id").eq("user_id", userId).maybeSingle();
  return !!data;
}

export function useMemberSession() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [portalAccess, setPortalAccess] = useState(false);
  const [suspended, setSuspended] = useState(false);

  // Supabase calls this once on startup, then again on every token refresh and
  // every time the app comes back to the foreground. Keep the same user object
  // unless the person actually changed, so those events don't reload everything.
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const next = session?.user ?? null;
      setUser((prev) => (prev && next && prev.id === next.id && prev.email === next.email ? prev : next));
      if (!next) {
        setProfile(null);
        setPortalAccess(false);
        setSuspended(false);
        setLoading(false);
        // Never show one member's cached data to the next person on this device.
        queryClient.clear();
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;
    let current = true;
    setLoading(true);
    setLoadFailed(false);
    Promise.all([loadProfile(user), loadPortalAccess(user.id), loadSuspended(user.id)])
      .then(([nextProfile, access, isSuspended]) => {
        if (!current) return;
        setProfile(nextProfile);
        setPortalAccess(access);
        setSuspended(isSuspended);
      })
      .catch(() => {
        if (current) setLoadFailed(true);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [user, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const refreshProfile = useCallback(async () => {
    if (!user) return null;
    try {
      const next = await loadProfile(user);
      setProfile(next);
      return next;
    } catch {
      return null;
    }
  }, [user]);

  return { user, profile, loading, loadFailed, retry, portalAccess, suspended, refreshProfile };
}

export type MemberSession = ReturnType<typeof useMemberSession>;

/**
 * Member screens read the one session that MemberLayout loads and passes down.
 * Calling useMemberSession() in each screen gave every screen its own copy, so
 * finishing the profile left the layout's copy stale and kept members stuck on
 * the "Complete profile" screen until they restarted the app.
 */
export function useMember() {
  return useOutletContext<MemberSession>();
}
