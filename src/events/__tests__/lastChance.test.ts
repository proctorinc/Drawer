import { describe, expect, it } from 'vitest';
import {
  countdownCopy,
  lastChanceDaysLeft,
  ornamentsHung,
} from '../useChristmas';
import type { ActiveEvent } from '@/api/events';

const event = (over: Partial<ActiveEvent> = {}): ActiveEvent => ({
  slug: 'christmas-2026',
  name: 'Doodlemas',
  theme: 'christmas',
  startsAt: '2026-11-27T00:00:00Z',
  endsAt: '2027-01-08T00:00:00Z',
  dayNumber: 36, // Jan 1
  countdownDays: 29,
  daysUntilCountdownEnd: 0,
  progress: { doodledDays: [], count: 0 },
  reactions: [],
  ...over,
});

describe('lastChanceDaysLeft', () => {
  it.each([
    [29, null],
    [35, null],
    [36, 7],
    [42, 1],
    [43, null],
  ])('on day %i is %s', (dayNumber, left) => {
    expect(lastChanceDaysLeft(event({ dayNumber }))).toBe(left);
  });

  it('is null when the event ends too soon after its countdown', () => {
    const short = event({ endsAt: '2027-01-01T00:00:00Z', dayNumber: 33 });
    expect(lastChanceDaysLeft(short)).toBeNull();
    expect(countdownCopy(short).day).toBe('happy holidays');
  });

  it('is null without a countdown', () => {
    expect(lastChanceDaysLeft(event({ countdownDays: null }))).toBeNull();
  });
});

it('ornamentsHung leaves out days drawn after the countdown', () => {
  const doodledDays = ['2026-11-27', '2026-12-25', '2026-12-26', '2027-01-02'];
  expect(ornamentsHung(event({ progress: { doodledDays, count: 4 } }))).toBe(2);
});
