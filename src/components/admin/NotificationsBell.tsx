import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Bell, CheckCheck } from "lucide-react";
import { memberKeys } from "@/lib/memberQueries";

/**
 * Checks for new notifications once a minute while the app is on screen, and
 * whenever it comes back to the foreground. It used to hold a live Supabase
 * Realtime connection per person, but the free plan allows only 200 of those at
 * once, so the 201st member would have been refused.
 */
export default function NotificationsBell({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const queryKey = memberKeys.notifications(userId);
  const { data: items = [] } = useQuery({
    queryKey,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notifications")
        .select("id, title, body, read_at, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return data;
    },
  });

  const unread = items.filter(n => !n.read_at).length;

  const markAll = async () => {
    await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", userId).is("read_at", null);
    await queryClient.invalidateQueries({ queryKey });
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative h-11 w-11"
          aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        >
          <Bell aria-hidden="true" className="h-4 w-4" />
          {unread > 0 && (
            <span aria-hidden="true" className="absolute top-1 right-1 h-4 min-w-4 px-1 text-[10px] font-medium rounded-full bg-primary text-primary-foreground flex items-center justify-center">
              {unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between p-3 border-b">
          <h2 className="text-sm font-semibold">Notifications</h2>
          {unread > 0 && (
            <Button size="sm" variant="ghost" className="min-h-11 text-xs" onClick={markAll}>
              <CheckCheck aria-hidden="true" className="h-3 w-3 mr-1" /> Mark all read
            </Button>
          )}
        </div>
        <div className="max-h-96 overflow-auto">
          {items.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-8">You're all caught up.</p>
          ) : (
            <ul>
              {items.map(n => (
                <li key={n.id} className={`p-3 border-b text-sm ${!n.read_at ? "bg-muted/30" : ""}`}>
                  <p className="font-medium text-sm">
                    {!n.read_at && <span className="sr-only">Unread: </span>}
                    {n.title}
                  </p>
                  {n.body && <p className="text-sm text-muted-foreground mt-0.5">{n.body}</p>}
                  <p className="text-xs text-muted-foreground mt-1">{new Date(n.created_at).toLocaleString()}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}