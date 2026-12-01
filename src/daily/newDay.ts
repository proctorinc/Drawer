import type { QueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/api/Api';

/** How long, at most, a client waits past midnight before refreshing the rest */
export const NEW_DAY_SPREAD_MS = 10_000;

/** The UTC day a refresh last ran for, so it runs once however many timers are showing */
let refreshedFor = '';

/**
 * A new page dropped at midnight UTC. Every open client notices in the same second, so
 * only the prompt, which the player is looking at, refetches straight away; everything
 * else waits a random moment up to NEW_DAY_SPREAD_MS, spreading the load across clients.
 *
 * Several countdowns can be on screen at once; only the first to wrap refreshes.
 */
export function refreshForNewDay(
  queryClient: QueryClient,
  now = new Date(),
  random = Math.random,
) {
  const day = now.toISOString().slice(0, 10);
  if (refreshedFor === day) return;
  refreshedFor = day;

  void queryClient.invalidateQueries({ queryKey: queryKeys.daily });
  setTimeout(
    () =>
      void queryClient.invalidateQueries({
        predicate: ({ queryKey }) => queryKey[0] !== queryKeys.daily[0],
      }),
    Math.floor(random() * NEW_DAY_SPREAD_MS),
  );
}

/** For tests: forget which day was refreshed */
export function resetNewDay() {
  refreshedFor = '';
}
