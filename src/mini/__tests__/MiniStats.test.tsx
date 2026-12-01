import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import MiniStats from '../MiniStats';
import { useMiniStats } from '../api';
import type { MiniStats as Stats } from '../types';

vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMiniStats: vi.fn(),
}));

const statsAre = (data: Stats | undefined) =>
  vi
    .mocked(useMiniStats)
    .mockReturnValue({ data } as ReturnType<typeof useMiniStats>);

afterEach(cleanup);

describe('MiniStats', () => {
  it('shows solves, streak, fastest, clean solves, places and average', () => {
    statsAre({
      solved: 12,
      clean: 9,
      streak: 4,
      bestStreak: 7,
      bestSeconds: 31,
      averageSeconds: 75,
      places: [5, 2, 1],
    });
    render(<MiniStats />);
    const text = screen.getByLabelText('your stats').textContent;
    for (const bit of [
      '12solved',
      '4day streakbest 7',
      '0:31fastest',
      '9no checks',
      '5',
      '1st',
      '2',
      '2nd',
      '1',
      '3rd',
      'avg1:15',
    ]) {
      expect(text).toContain(bit);
    }
  });

  it('dashes the times before a first solve, and hides while loading', () => {
    statsAre({
      solved: 0,
      clean: 0,
      streak: 0,
      bestStreak: 0,
      bestSeconds: null,
      averageSeconds: null,
      places: [0, 0, 0],
    });
    render(<MiniStats />);
    expect(screen.getByLabelText('your stats').textContent).toContain(
      '–fastest',
    );
    cleanup();
    statsAre(undefined);
    render(<MiniStats />);
    expect(screen.queryByLabelText('your stats')).toBeNull();
  });
});
