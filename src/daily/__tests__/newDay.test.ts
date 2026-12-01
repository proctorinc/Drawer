import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NEW_DAY_SPREAD_MS, refreshForNewDay, resetNewDay } from '../newDay';

describe('refreshForNewDay', () => {
  let client: QueryClient;
  let invalidated: Array<Array<unknown>>;

  beforeEach(() => {
    vi.useFakeTimers();
    resetNewDay();
    client = new QueryClient();
    fill();
    invalidated = [];
    client.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'invalidate') {
        invalidated.push([...event.query.queryKey]);
      }
    });
  });

  afterEach(() => vi.useRealTimers());

  /** Cached, fresh data: as if each query had refetched */
  const fill = () => {
    for (const key of [['daily'], ['myProfile'], ['mini', 'today']]) {
      client.setQueryData(key, 'old');
    }
  };

  const midnight = new Date('2026-12-02T00:00:00Z');

  it('refreshes the prompt at once and the rest within the spread', () => {
    refreshForNewDay(client, midnight, () => 0.5);
    expect(invalidated).toEqual([['daily']]);

    vi.advanceTimersByTime(NEW_DAY_SPREAD_MS / 2);
    expect(invalidated).toEqual([['daily'], ['myProfile'], ['mini', 'today']]);
  });

  it('runs once a day however many countdowns wrap', () => {
    refreshForNewDay(client, midnight, () => 0);
    refreshForNewDay(client, midnight, () => 0);
    vi.runAllTimers();
    expect(invalidated).toHaveLength(3);

    fill();
    refreshForNewDay(client, new Date('2026-12-03T00:00:00Z'), () => 0);
    vi.runAllTimers();
    expect(invalidated).toHaveLength(6);
  });
});
