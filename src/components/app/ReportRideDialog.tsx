import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import type { MemberRide } from "@/lib/memberQueries";
import { REPORT_DETAILS_MAX, REPORT_REASONS, safetyMessage, type ReportReason } from "@/lib/safety";

interface Props {
  ride: MemberRide | null;
  onClose: () => void;
  onBlocked: () => Promise<unknown>;
}

export default function ReportRideDialog({ ride, onClose, onBlocked }: Props) {
  const { toast } = useToast();
  const [reason, setReason] = useState<ReportReason | "">("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const driver = ride?.driverName || "this driver";

  useEffect(() => {
    setReason("");
    setDetails("");
  }, [ride?.id]);

  const sendReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ride || busy) return;
    if (!reason) {
      toast({ title: "Pick a reason", variant: "destructive" });
      return;
    }
    setBusy(true);
    const { error } = await supabase.rpc("report_ride", {
      _ride_id: ride.id,
      _reason: reason,
      _details: details.trim() || undefined,
    });
    setBusy(false);
    if (error) {
      toast({ title: "Could not send report", description: safetyMessage(error), variant: "destructive" });
      return;
    }
    toast({ title: "Report sent", description: "Club officers have been notified. The driver isn't told who reported." });
    onClose();
  };

  const block = async () => {
    if (!ride || busy) return;
    if (!confirm(`Block ${driver}? You won't see their rides, and you can't share a ride.`)) return;
    setBusy(true);
    const { error } = await supabase.rpc("block_member", { _user_id: ride.driver_user_id });
    setBusy(false);
    if (error) {
      toast({ title: "Could not block", description: safetyMessage(error), variant: "destructive" });
      return;
    }
    toast({ title: "Member blocked", description: "You can undo this in Profile." });
    onClose();
    await onBlocked();
  };

  return (
    <Dialog open={!!ride} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Report or block</DialogTitle>
          <DialogDescription>
            Ride to {ride?.events.title}, offered by {driver}.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={sendReport} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="report-reason">What's wrong?</Label>
            <Select value={reason} onValueChange={(v) => setReason(v as ReportReason)}>
              <SelectTrigger id="report-reason" className="min-h-11">
                <SelectValue placeholder="Select a reason" />
              </SelectTrigger>
              <SelectContent>
                {REPORT_REASONS.map((r) => (
                  <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="report-details">Details (optional)</Label>
            <Textarea
              id="report-details"
              value={details}
              maxLength={REPORT_DETAILS_MAX}
              onChange={(e) => setDetails(e.target.value)}
            />
          </div>
          <Button type="submit" className="w-full min-h-11" disabled={busy}>Send report to officers</Button>
        </form>
        <div className="border-t border-border pt-4 space-y-2">
          <p className="text-sm text-muted-foreground">
            Blocking hides their rides from you, and you can't share a ride. They aren't told.
          </p>
          <Button type="button" variant="outline" className="w-full min-h-11" disabled={busy} onClick={block}>
            Block {driver}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
