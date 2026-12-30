import { useCallback, useEffect, useState } from "react";
import { format, parseISO } from "date-fns";
import { Flag } from "lucide-react";
import LoadingState from "@/components/app/LoadingState";
import LoadError from "@/components/app/LoadError";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { reasonLabel } from "@/lib/safety";

type Report = Tables<"content_reports">;

/** Member reports about rides, plus the list of suspended members. */
export default function ReportsManager({ userId }: { userId: string }) {
  const { toast } = useToast();
  const [reports, setReports] = useState<Report[] | null>(null);
  const [suspended, setSuspended] = useState<string[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    const [r, s] = await Promise.all([
      supabase.from("content_reports").select("*").order("status").order("created_at", { ascending: false }).limit(100),
      supabase.from("member_suspensions").select("user_id").order("created_at", { ascending: false }),
    ]);
    if (r.error || s.error) {
      setFailed(true);
      return;
    }
    const ids = new Set<string>(s.data.map((x) => x.user_id));
    r.data.forEach((x) => {
      ids.add(x.reported_user_id);
      if (x.reporter_id) ids.add(x.reporter_id);
    });
    if (ids.size > 0) {
      const { data } = await supabase.from("profiles").select("user_id, full_name").in("user_id", [...ids]);
      setNames(Object.fromEntries((data ?? []).map((p) => [p.user_id, p.full_name])));
    }
    setSuspended(s.data.map((x) => x.user_id));
    setReports(r.data);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const nameOf = (id: string | null) => (id && names[id]) || "Member";

  const run = async (done: string, action: () => PromiseLike<{ error: { message: string } | null }>) => {
    setBusy(true);
    const { error } = await action();
    if (error) toast({ title: "That didn't work", description: error.message, variant: "destructive" });
    else toast({ title: done });
    await load();
    setBusy(false);
  };

  const removeRide = (report: Report) => {
    if (!confirm("Remove this ride? Anyone with a seat gets a notification.")) return;
    void run("Ride removed", () => supabase.rpc("remove_ride", { _ride_id: report.ride_id! }));
  };

  const suspend = (id: string) => {
    if (!confirm(`Suspend ${nameOf(id)}? Their upcoming rides are cancelled and they lose access to the member portal.`)) return;
    void run("Member suspended", () => supabase.from("member_suspensions").insert({ user_id: id }));
  };

  const resolve = (report: Report) =>
    void run("Report closed", () =>
      supabase
        .from("content_reports")
        .update({ status: "resolved", resolved_at: new Date().toISOString(), resolved_by: userId })
        .eq("id", report.id),
    );

  if (failed) return <LoadError what="reports" onRetry={load} />;
  if (!reports) return <LoadingState label="Loading reports" className="py-12" />;

  return (
    <div className="space-y-6 max-w-3xl">
      <p className="text-sm text-muted-foreground">
        Rides that members reported. Please look at each one the day it comes in.
      </p>

      {reports.length === 0 ? (
        <div className="bg-background border border-dashed border-border rounded-lg p-10 text-center text-sm text-muted-foreground">
          <Flag aria-hidden="true" className="h-8 w-8 mx-auto mb-3 opacity-50" />
          No reports.
        </div>
      ) : (
        <ul className="space-y-3">
          {reports.map((r) => (
            <li key={r.id} className="bg-background border border-border rounded-lg p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-medium">{reasonLabel(r.reason)}</h2>
                  <p className="text-sm text-muted-foreground">
                    {nameOf(r.reported_user_id)}'s ride to {r.ride_title}
                  </p>
                </div>
                <Badge variant={r.status === "open" ? "default" : "secondary"}>{r.status === "open" ? "Open" : "Closed"}</Badge>
              </div>
              <div className="text-sm space-y-1">
                <p><span className="text-muted-foreground">Ride note: </span>{r.ride_note || "None"}</p>
                {r.details && <p><span className="text-muted-foreground">Report: </span>{r.details}</p>}
                <p className="text-xs text-muted-foreground">
                  Reported by {nameOf(r.reporter_id)}, {format(parseISO(r.created_at), "MMMM d 'at' h:mm a")}
                </p>
              </div>
              {r.status === "open" && (
                <div className="flex flex-wrap gap-2">
                  {r.ride_id && (
                    <Button size="sm" variant="outline" className="min-h-11" disabled={busy} onClick={() => removeRide(r)}>
                      Remove ride
                    </Button>
                  )}
                  {!suspended.includes(r.reported_user_id) && r.reported_user_id !== userId && (
                    <Button size="sm" variant="outline" className="min-h-11" disabled={busy} onClick={() => suspend(r.reported_user_id)}>
                      Suspend member
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" className="min-h-11" disabled={busy} onClick={() => resolve(r)}>
                    Close report
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {suspended.length > 0 && (
        <section aria-labelledby="suspended-title" className="space-y-3">
          <h2 id="suspended-title" className="text-base font-semibold">Suspended members</h2>
          <ul className="bg-background border border-border rounded-lg divide-y divide-border">
            {suspended.map((id) => (
              <li key={id} className="flex items-center justify-between gap-3 p-3 text-sm">
                <span className="font-medium">{nameOf(id)}</span>
                <Button
                  size="sm"
                  variant="outline"
                  className="min-h-11"
                  disabled={busy}
                  aria-label={`Let ${nameOf(id)} back in`}
                  onClick={() => run("Suspension lifted", () => supabase.from("member_suspensions").delete().eq("user_id", id))}
                >
                  Let back in
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
