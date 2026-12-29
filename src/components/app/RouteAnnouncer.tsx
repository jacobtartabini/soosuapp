import { useEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import { pageTitleFor } from "@/lib/member";

const SITE = "Special Olympics at Ohio State";

const TITLES: Record<string, string> = {
  "/": SITE,
  "/about": "Our mission",
  "/get-involved": "Get involved",
  "/join": "Join us",
  "/events": "Events calendar",
  "/events/list": "Events list",
  "/polar-plunge": "Polar Plunge",
  "/sponsors": "Our partners",
  "/become-a-sponsor": "Become a sponsor",
  "/leadership": "Leadership team",
  "/contact": "Contact",
  "/donation-success": "Thank you",
  "/auth": "Sign in to My Club",
  "/admin": "Officer portal",
  "/privacy": "Privacy policy",
  "/terms": "Terms",
};

export function siteTitleFor(pathname: string): string {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (clean === "/app" || clean.startsWith("/app/")) return pageTitleFor(clean);
  const title = TITLES[clean] ?? "Page not found";
  return title === SITE ? SITE : `${title} · ${SITE}`;
}

/**
 * A single-page app doesn't reload between pages, so screen readers stay silent
 * and the scroll position carries over. This names each page, moves focus to
 * its content and starts it at the top. The member app does its own focus.
 */
export default function RouteAnnouncer() {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  const lastPath = useRef(pathname);

  useEffect(() => {
    document.title = siteTitleFor(pathname);
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    if (pathname.startsWith("/app")) return;
    // Back and Forward keep the place the browser restores.
    if (navigationType !== "POP") window.scrollTo(0, 0);
    document.getElementById("main-content")?.focus({ preventScroll: true });
  }, [pathname, navigationType]);

  return null;
}
