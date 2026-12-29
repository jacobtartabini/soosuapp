import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { setAccessibility, useAccessibility, type AccessibilityKey } from "@/lib/accessibility";

const OPTIONS: { key: AccessibilityKey; label: string; help: string }[] = [
  { key: "contrast", label: "Higher contrast", help: "Darker text, outlines and buttons." },
  { key: "text", label: "Larger text", help: "Makes everything about 25% bigger." },
  { key: "targets", label: "Bigger buttons", help: "Makes buttons and fields easier to tap." },
  { key: "links", label: "Underline links", help: "Makes links easier to spot." },
  { key: "motion", label: "Less motion", help: "Turns off animations." },
];

export default function AccessibilitySettings() {
  const settings = useAccessibility();
  const { toast } = useToast();

  const change = async (key: AccessibilityKey, on: boolean) => {
    if (await setAccessibility(key, on)) return;
    toast({
      title: "Setting not saved to your account",
      description: "It applies for now but may reset. Check your connection and try again.",
      variant: "destructive",
    });
  };

  return (
    <section aria-labelledby="accessibility-title" className="bg-background border border-border rounded-lg p-5 space-y-4">
      <div>
        <h2 id="accessibility-title" className="text-base font-semibold">Accessibility</h2>
        <p className="text-sm text-muted-foreground">
          Changes apply right away and follow your account to other devices.
        </p>
      </div>
      <div className="divide-y divide-border rounded-md border border-border">
        {OPTIONS.map(({ key, label, help }) => (
          <div key={key} className="flex items-center justify-between gap-4 p-3">
            <div>
              <Label htmlFor={`a11y-${key}`} className="text-sm font-medium">{label}</Label>
              <p id={`a11y-${key}-help`} className="text-xs text-muted-foreground">{help}</p>
            </div>
            <Switch
              id={`a11y-${key}`}
              aria-describedby={`a11y-${key}-help`}
              checked={settings[key]}
              onCheckedChange={(on) => change(key, on)}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
