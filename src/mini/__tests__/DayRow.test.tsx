import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DayRow } from '../MiniArchivePage';
import { time } from './players';
import type { ReactNode } from 'react';
import type { User } from '@/api/Api';
import type { MiniArchiveDay } from '../types';

vi.mock('@/api/apiClient', () => ({ fetchAPI: vi.fn() }));
vi.mock('@/auth/hooks/useUser', () => ({ default: () => ({ id: 'me' }) }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="#">{children}</a>,
}));
vi.mock('@/pages/profile/components/profile-icons/UserProfileIcon', () => ({
  UserProfileIcon: ({ user: u }: { user: User }) => (
    <i data-testid="face">{u.id}</i>
  ),
}));

const day = (players: MiniArchiveDay['players']): MiniArchiveDay => ({
  nytDate: '2026-10-01',
  playDay: '2026-10-31',
  width: 5,
  height: 5,
  solve: null,
  players,
});

afterEach(cleanup);

describe('DayRow', () => {
  it('shows nothing extra when nobody played', () => {
    render(<DayRow day={day([])} isToday={false} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the best three faces, the best time and how many more', () => {
    render(
      <DayRow
        day={day([
          time('ann', 30),
          time('bo', 40),
          time('cy', 50),
          time('di', 60),
          time('ed', 70),
        ])}
        isToday={false}
      />,
    );
    expect(
      screen.getAllByTestId('face').map((face) => face.textContent),
    ).toEqual(['ann', 'bo', 'cy']);
    expect(screen.getByText('+2')).toBeTruthy();
    expect(screen.getByText('best 0:30')).toBeTruthy();
  });

  it('lists everyone when the players are tapped, and folds up again', () => {
    render(
      <DayRow day={day([time('ann', 30), time('bo', 40)])} isToday={false} />,
    );
    const players = screen.getByRole('button');
    expect(screen.queryByRole('list')).toBeNull();

    fireEvent.click(players);
    expect(players.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);

    fireEvent.click(players);
    expect(screen.queryByRole('list')).toBeNull();
  });
});
