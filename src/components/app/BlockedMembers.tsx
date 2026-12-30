import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useMember } from "@/hooks/useMemberSession";
import { useToast } from "@/hooks/use-toast";
import { memberKeys, myBlocksQuery } from "@/lib/memberQueries";

export default function BlockedMembers() {
  const { user } = useMember();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: blocks = [] } = useQuery(myBlocksQuery(user!.id));

  const unblock = async (blockedId: string) => {
    const { error } = await supabase
      .from("user_blocks")
      .delete()
      .eq("blocker_id", user!.id)
      .eq("blocked_id", blockedId);
    if (error) {
      toast({ title: "Could not unblock", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Member unblocked" });
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: memberKeys.blocks(user!.id) }),
      queryClient.invalidateQueries({ queryKey: memberKeys.rides }),
    ]);
  };

  return (
    <section aria-labelledby="blocked-title" className="bg-background border border-border rounded-lg p-5 space-y-3">
      <div>
        <h2 id="blocked-title" className="text-base font-semibold">Blocked members</h2>
        <p className="text-sm text-muted-foreground">
          {blocks.length === 0
            ? "You haven't blocked anyone. To block a driver, use Report or block on their ride."
            : "You don't see their rides, and you can't share a ride."}
        </p>
      </div>
      {blocks.length > 0 && (
        <ul className="divide-y divide-border rounded-md border border-border">
          {blocks.map((b) => {
            const name = b.full_name || "Member";
            return (
              <li key={b.user_id} className="flex items-center justify-between gap-3 p-3">
                <span className="text-sm font-medium">{name}</span>
                <Button size="sm" variant="outline" className="min-h-11" aria-label={`Unblock ${name}`} onClick={() => unblock(b.user_id)}>
                  Unblock
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
