import { CONTACT_EMAIL, PRIVACY_URL, TERMS_URL } from "@/lib/safety";
import { cn } from "@/lib/utils";

const linkClass = "text-foreground underline underline-offset-2 hover:text-primary inline-flex items-center min-h-11";

/**
 * Contact, privacy policy and terms. Apple wants all three reachable inside the
 * app. Full addresses, so the iPhone app opens the pages in Safari.
 */
export default function HelpLinks({ className }: { className?: string }) {
  return (
    <p className={cn("flex flex-wrap items-center gap-x-4", className)}>
      <a href={`mailto:${CONTACT_EMAIL}`} className={linkClass}>{CONTACT_EMAIL}</a>
      <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>Privacy policy</a>
      <a href={TERMS_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>Terms</a>
    </p>
  );
}
