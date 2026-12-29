import { QueryClient } from "@tanstack/react-query";

/**
 * One cache for the whole app. Screens share results instead of asking the
 * database again on every tab change, which keeps load low when the whole club
 * is online at once.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      retry: 2,
      // Spread retries out so hundreds of phones don't all retry in lockstep.
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 10_000) + Math.random() * 1000,
    },
  },
});
