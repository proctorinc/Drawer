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
          nytDate: '2026-10-31',
          times: [time('ann', 42), time('me', 75), time('bo', 30, true)],
          waiting: [],
        }}
      />,
    );
    const rows = screen.getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      '1annann0:42',
      '2meme1:15',
      '3bobowith help0:30',
    ]);
    expect(rows[1].className).toContain('bg-butter');
    expect(rows[0].className).not.toContain('bg-butter');
  });

  it("says when nobody's finished, and shows who's still to play", () => {
    render(
      <Leaderboard
        times={{
          nytDate: '2026-10-31',
          times: [],
          waiting: [user('ann'), user('me')],
        }}
        live
      />,
    );
    expect(
      screen.getByText("nobody's finished it yet. first in wins."),
    ).toBeTruthy();
    expect(screen.getByText('live')).toBeTruthy();
    const stillToPlay = screen.getByText('still to play').parentElement!;
    expect(
      within(stillToPlay)
        .getAllByTestId('face')
        .map((face) => face.textContent),
    ).toEqual(['ann', 'me']);
  });
});
