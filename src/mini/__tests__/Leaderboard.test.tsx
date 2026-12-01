import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { Leaderboard } from '../Leaderboard';
import { time, user } from './players';
import type { User } from '@/api/Api';

vi.mock('@/api/apiClient', () => ({ fetchAPI: vi.fn() }));
vi.mock('@/auth/hooks/useUser', () => ({ default: () => ({ id: 'me' }) }));
vi.mock('@/pages/profile/components/profile-icons/UserProfileIcon', () => ({
  UserProfileIcon: ({ user: u }: { user: User }) => (
    <i data-testid="face">{u.id}</i>
  ),
}));

afterEach(cleanup);

describe('Leaderboard', () => {
  it('lists finishes best first with place, face and time, you picked out', () => {
    render(
      <Leaderboard
        times={{
          day: '2026-10-31',
          times: [
            time('ann', 42),
            time('me', 75, [20, 60]),
            time('bo', 30, [], true),
          ],
          waiting: [],
        }}
      />,
    );
    const rows = screen.getAllByRole('listitem');
    // A clean solve shows only its time; checks show as a count
    expect(rows.map((row) => row.textContent)).toEqual([
      '1annann0:42',
      '2meme2 2 checks used1:15',
      '3bobowith help0:30',
    ]);
    // Each finish is a bar on one shared scale, marked where checks went
    expect(
      screen.getAllByRole('img').map((line) => line.getAttribute('aria-label')),
    ).toEqual([
      '0:42, no checks',
      '1:15, checks at 0:20, 1:00',
      '0:30, no checks',
    ]);
    expect(rows[1].className).toContain('bg-butter');
    expect(rows[0].className).not.toContain('bg-butter');
  });

  it("says when nobody's finished, and shows who's still to play", () => {
    render(
      <Leaderboard
        times={{
          day: '2026-10-31',
          times: [],
          waiting: [user('ann'), user('me')],
        }}
        live
      />,
    );
    expect(screen.getByText('first in wins')).toBeTruthy();
    expect(screen.getByText('live')).toBeTruthy();
    const stillToPlay = screen.getByText('still to play').closest('section')!;
    expect(
      within(stillToPlay)
        .getAllByTestId('face')
        .map((face) => face.textContent),
    ).toEqual(['ann', 'me']);
  });

  it("holds back the times and order until you've finished", () => {
    render(
      <Leaderboard
        times={{
          day: '2026-10-31',
          locked: true,
          times: [],
          finished: [user('ann'), user('bo')],
          waiting: [user('me')],
        }}
      />,
    );
    expect(screen.getByText('finish it to see the times')).toBeTruthy();
    expect(screen.queryByText(/\d:\d\d/)).toBeNull();
    expect(
      screen.getAllByTestId('face').map((face) => face.textContent),
    ).toEqual(['ann', 'bo', 'me']);
  });
});
