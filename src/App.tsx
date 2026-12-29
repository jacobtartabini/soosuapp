import { lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { SpeedInsights } from "@vercel/speed-insights/react";
import { Analytics } from "@vercel/analytics/react";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import Navigation from "./components/Navigation";
import Footer from "./components/Footer";
import Home from "./pages/Home";
import LoadingState from "./components/app/LoadingState";
import RouteAnnouncer from "./components/app/RouteAnnouncer";
import { queryClient } from "./lib/queryClient";
import { attachAuthDeepLinkListener } from "./lib/nativeAuth";

// Each page downloads only when it is opened, so a member never downloads the
// officer tools and a website visitor never downloads the member app.
const About = lazy(() => import("./pages/About"));
const GetInvolved = lazy(() => import("./pages/GetInvolved"));
const JoinUs = lazy(() => import("./pages/JoinUs"));
const Events = lazy(() => import("./pages/Events"));
const EventsCalendar = lazy(() => import("./pages/EventsCalendar"));
const PolarPlunge = lazy(() => import("./pages/PolarPlunge"));
const CurrentSponsors = lazy(() => import("./pages/CurrentSponsors"));
const BecomeASponsor = lazy(() => import("./pages/BecomeASponsor"));
const Leadership = lazy(() => import("./pages/Leadership"));
const Contact = lazy(() => import("./pages/Contact"));
const NotFound = lazy(() => import("./pages/NotFound"));
const DonationSuccess = lazy(() => import("./pages/DonationSuccess"));
const Auth = lazy(() => import("./pages/Auth"));
const Admin = lazy(() => import("./pages/Admin"));
const Privacy = lazy(() => import("./pages/Privacy"));
const Terms = lazy(() => import("./pages/Terms"));
const MemberLayout = lazy(() => import("./pages/app/MemberLayout"));
const MemberHome = lazy(() => import("./pages/app/MemberHome"));
const MemberSchedule = lazy(() => import("./pages/app/MemberSchedule"));
const MemberSports = lazy(() => import("./pages/app/MemberSports"));
const MemberRides = lazy(() => import("./pages/app/MemberRides"));
const MemberMessages = lazy(() => import("./pages/app/MemberMessages"));
const MemberProfile = lazy(() => import("./pages/app/MemberProfile"));

const isNative = Capacitor.isNativePlatform();
attachAuthDeepLinkListener();

const AppContent = () => {
  const { pathname } = useLocation();
  const hideChrome = pathname === "/admin" || pathname === "/auth" || pathname.startsWith("/app");

  // The member app and officer portal bring their own <main>; a page may only have one.
  const Main = pathname.startsWith("/app") || pathname === "/admin" ? "div" : "main";

  return (
    <div className="flex flex-col min-h-screen">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:bg-background focus:text-foreground focus:px-4 focus:py-3 focus:rounded-md focus:shadow-lg focus:font-semibold focus:ring-2 focus:ring-ring"
      >
        Skip to main content
      </a>
      <RouteAnnouncer />
      {!hideChrome && <Navigation />}
      <Main {...(Main === "main" ? { id: "main-content", tabIndex: -1 } : {})} className="flex-1 focus:outline-none">
        <Suspense fallback={<LoadingState size="lg" label="Loading page" className="min-h-screen" />}>
        <Routes>
          <Route path="/" element={isNative ? <Navigate to="/app" replace /> : <Home />} />
          <Route path="/about" element={<About />} />
          <Route path="/get-involved" element={<GetInvolved />} />
          <Route path="/join" element={<JoinUs />} />
          <Route path="/events" element={<EventsCalendar />} />
          <Route path="/events/list" element={<Events />} />
          <Route path="/polar-plunge" element={<PolarPlunge />} />
          <Route path="/sponsors" element={<CurrentSponsors />} />
          <Route path="/become-a-sponsor" element={<BecomeASponsor />} />
          <Route path="/leadership" element={<Leadership />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/donation-success" element={<DonationSuccess />} />
          <Route path="/auth" element={<Auth />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/app" element={<MemberLayout />}>
            <Route index element={<MemberHome />} />
            <Route path="schedule" element={<MemberSchedule />} />
            <Route path="sports" element={<MemberSports />} />
            <Route path="rides" element={<MemberRides />} />
            <Route path="messages" element={<MemberMessages />} />
            <Route path="profile" element={<MemberProfile />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
      </Main>
      {!hideChrome && <Footer />}
    </div>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <SpeedInsights />
      <Analytics />
      <BrowserRouter>
        <AppContent />
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
