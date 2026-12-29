import { createRoot } from "react-dom/client";
import { Capacitor } from "@capacitor/core";
import App from "./App.tsx";
import ErrorBoundary from "./components/app/ErrorBoundary";
import { initAccessibility } from "./lib/accessibility";
import { initCrashReporting } from "./lib/crashReporting";
import "./index.css";

initCrashReporting();
initAccessibility();

// Lets CSS follow the iPhone's text size setting (Dynamic Type) in the iOS app.
document.documentElement.classList.add(`platform-${Capacitor.getPlatform()}`);

// After a new version is deployed, a page left open may ask for a file that no
// longer exists. Reload once to pick up the new version.
window.addEventListener("vite:preloadError", (event) => {
  const last = Number(sessionStorage.getItem("chunk-reload") ?? 0);
  if (Date.now() - last < 60_000) return;
  sessionStorage.setItem("chunk-reload", String(Date.now()));
  event.preventDefault();
  window.location.reload();
});

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
