import type { ActiveEvent } from '@/api/events';
import { useActiveEvent } from '@/api/events';
import useAuth from '@/auth/hooks/useAuth';

/** The live event when it's the Christmas one, otherwise null */
export function useChristmas(): ActiveEvent | null {
  const { isAuthenticated } = useAuth();
  const { data: event } = useActiveEvent(isAuthenticated);
  return event?.theme === 'christmas' ? event : null;
}

const DAY_MS = 86_400_000;

/** How long the catch-up week is (server: events.LastChanceDays) */
const LAST_CHANCE_DAYS = 7;

/**
 * Days left (today included) in the event's last-chance week: its final seven
 * days, when the countdown's over but missed days can still be drawn. Null
 * outside it, or for an event that ends too soon after its countdown to have one.
 */
export function lastChanceDaysLeft(event: ActiveEvent): number | null {
  const { startsAt, endsAt, dayNumber, countdownDays } = event;
  if (countdownDays === null) return null;
  const length = Math.ceil(
    (new Date(endsAt).getTime() - new Date(startsAt).getTime()) / DAY_MS,
  );
  if (length - LAST_CHANCE_DAYS < countdownDays) return null;
  const left = length - dayNumber + 1;
  return left >= 1 && left <= LAST_CHANCE_DAYS ? left : null;
}

/** Date line copy, e.g. "day 23 of 29" + "3 sleeps till christmas" */
export function countdownCopy(event: ActiveEvent) {
  const { dayNumber, countdownDays, daysUntilCountdownEnd } = event;
  const lastDays = lastChanceDaysLeft(event);
  if (lastDays !== null) {
    return {
      day: 'last chance!',
      left: lastDays === 1 ? 'last day' : `${lastDays} days left`,
    };
  }
  if (countdownDays === null || dayNumber > countdownDays) {
    return { day: 'happy holidays', left: 'see your tree' };
  }
  if (daysUntilCountdownEnd === 0) {
    return {
      day: `day ${dayNumber} of ${countdownDays}`,
      left: 'merry christmas!',
    };
  }
  const sleeps = daysUntilCountdownEnd ?? 0;
  return {
    day: `day ${dayNumber} of ${countdownDays}`,
    left: `${sleeps} ${sleeps === 1 ? 'sleep' : 'sleeps'} till christmas`,
  };
}

/** YYYY-MM-DD for each countdown day, starting with the event's first */
export function countdownDates(event: ActiveEvent): Array<string> {
  const start = new Date(event.startsAt).getTime();
  return Array.from({ length: event.countdownDays ?? 0 }, (_, i) =>
    new Date(start + i * DAY_MS).toISOString().slice(0, 10),
  );
}

/** Countdown days drawn; progress.count also has the days drawn after it */
export function ornamentsHung(event: ActiveEvent): number {
  const drawn = new Set(event.progress.doodledDays);
  return countdownDates(event).filter((day) => drawn.has(day)).length;
}

/** The house colors for event chrome, cycled across lights and ornaments */
export const XMAS_COLORS = ['#e5483b', '#2f9e5b', '#ffb400'];
