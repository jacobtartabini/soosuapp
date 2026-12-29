import { Button } from "@/components/ui/button";

/** Shown when a screen's data can't be loaded, so a failure never looks like "nothing here". */
export default function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="alert" className="border border-border bg-background rounded-lg p-6 text-center space-y-3 max-w-3xl">
      <p className="text-base">We couldn&apos;t load {what}. Check your connection and try again.</p>
      <Button className="min-h-11" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
