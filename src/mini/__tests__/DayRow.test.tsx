import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DayRow } from '../MiniArchivePage';
import { isCatchUp } from '../api';
import { time, user } from './players';
import type { ReactNode } from 'react';
import type { User } from '@/api/Api';
import type { MiniArchiveDay } from '../types';

vi.mock('@/api/apiClient', () => ({ fetchAPI: vi.fn() }));
vi.mock('@/auth/hooks/useUser', () => ({ default: () => ({ id: 'me' }) }));
// The real one needs a query client to refresh things at midnight
vi.mock('@/daily/CountdownTimer', () => ({
  CountDownTimer: () => <span>3h 12m</span>,
}));
vi.mock('@tanstack/react-router', () => ({
  Link: ({
    children,
    to,
    params,
    ...props
  }: {
    children: ReactNode;
    to: string;
    params?: { day: string };
    'aria-label'?: string;
  }) => (
    <a
      href={params ? to.replace('$day', params.day) : to}
      aria-label={props['aria-label']}
    >
      {children}
    </a>
  ),
}));
vi.mock('@/pages/profile/components/profile-icons/UserProfileIcon', () => ({
  UserProfileIcon: ({ user: u }: { user: User }) => (
    <i data-testid="face">{u.id}</i>
  ),
}));

const day = (
  players: MiniArchiveDay['players'],
  more: Partial<MiniArchiveDay> = {},
): MiniArchiveDay => ({
  day: '2026-10-01',
  special: false,
  width: 5,
  height: 5,
  shape: ['#....', '.....', '.....', '.....', '....#'],
  solve: null,
  players,
  finished: [],
  // Over by default: today's and yesterday's are the playable ones
  playable: false,
  ...more,
});

afterEach(cleanup);

describe('DayRow', () => {
  it('shows nothing extra when nobody played', () => {
    render(<DayRow day={day([])} isToday={false} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('puts the winner first, with their time, then the rest of the faces', () => {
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
    // ann won; then the next three faces, and one more
    expect(
      screen.getAllByTestId('face').map((face) => face.textContent),
    ).toEqual(['ann', 'bo', 'cy', 'di']);
    expect(screen.getByText('+1')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'won by ann in 0:30, 5 played' }),
    ).toBeTruthy();
  });

  it('crowns everyone tied for first', () => {
    render(
      <DayRow
        day={day([time('ann', 30), time('bo', 30), time('cy', 50)])}
        isToday={false}
      />,
    );
    expect(screen.getByText('ann & bo')).toBeTruthy();
  });

  it('heads a day with the day it ran, never an AI title or theme', () => {
    // Oct 1 2026 is a Thursday. The API may send a title and theme: they're not shown
    const titled = {
      ...day([]),
      title: 'night shift',
      theme: 'nocturnal',
    } as MiniArchiveDay;
    render(<DayRow day={titled} isToday />);
    expect(screen.queryByText('night shift')).toBeNull();
    expect(screen.queryByText('nocturnal')).toBeNull();
    expect(screen.getByText("thursday's puzzle")).toBeTruthy();
    expect(screen.getByText('today')).toBeTruthy();
  });

  it('marks the weekly special', () => {
    render(<DayRow day={day([], { special: true })} isToday={false} />);
    expect(screen.getByText('weekly special')).toBeTruthy();
    cleanup();
    render(<DayRow day={day([])} isToday={false} />);
    expect(screen.queryByText('weekly special')).toBeNull();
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

  it('opens a day still to play on its grid, and a finished one on its standings', () => {
    render(<DayRow day={day([], { playable: true })} isToday />);
    expect(
      screen.getAllByRole('link').map((link) => link.getAttribute('href')),
    ).toEqual(['/mini/2026-10-01']);
    cleanup();

    render(
      <DayRow
        day={day([time('me', 30)], {
          solve: {
            seconds: 30,
            checks: [],
            assisted: false,
            solvedAt: '2026-11-30T10:00:00Z',
          },
        })}
        isToday={false}
      />,
    );
    expect(
      screen.getAllByRole('link').map((link) => link.getAttribute('href')),
    ).toEqual(['/mini/2026-10-01/standings', '/mini/2026-10-01']);
    expect(
      screen.getByRole('link', { name: 'view your grid' }).getAttribute('href'),
    ).toBe('/mini/2026-10-01');
  });

  it("opens today's standings on the home page", () => {
    render(
      <DayRow
        day={day([time('me', 30)], {
          solve: {
            seconds: 30,
            checks: [],
            assisted: false,
            solvedAt: '2026-11-30T10:00:00Z',
          },
        })}
        isToday
      />,
    );
    expect(
      screen.getAllByRole('link').map((link) => link.getAttribute('href')),
    ).toEqual(['/mini', '/mini/2026-10-01']);
  });

  it("shows who's done a day you haven't, with no times", () => {
    render(
      <DayRow
        day={day([], { finished: [user('ann'), user('bo')] })}
        isToday={false}
      />,
    );
    expect(
      screen.getAllByTestId('face').map((face) => face.textContent),
    ).toEqual(['ann', 'bo']);
    expect(screen.getByText('times after you finish')).toBeTruthy();
    // Nothing to open: no times to list
    expect(screen.queryByRole('button')).toBeNull();
  });

  it("sends a day that's over and unplayed to its standings, marked over", () => {
    render(<DayRow day={day([time('ann', 30)])} isToday={false} />);
    expect(
      screen.getAllByRole('link').map((link) => link.getAttribute('href')),
    ).toEqual(['/mini/2026-10-01/standings']);
    expect(screen.getByText('over')).toBeTruthy();
    expect(screen.queryByLabelText('play')).toBeNull();
  });

  it("calls yesterday's, still unplayed, a last chance", () => {
    render(<DayRow day={day([], { playable: true })} isToday={false} />);
    expect(screen.getByText(/last chance/)).toBeTruthy();
    expect(screen.getByLabelText('play')).toBeTruthy();
    cleanup();
    render(<DayRow day={day([], { playable: true })} isToday />);
    expect(screen.queryByText(/last chance/)).toBeNull();
  });
});

describe('catching up', () => {
  it('marks an earlier day you can still play, and nothing else', () => {
    const { container } = render(
      <DayRow day={day([], { playable: true })} isToday={false} />,
    );
    expect(container.querySelector('[data-catch-up]')).not.toBeNull();
    cleanup();
    const today = render(<DayRow day={day([], { playable: true })} isToday />);
    expect(today.container.querySelector('[data-catch-up]')).toBeNull();
  });

  it('counts only an earlier, unsolved, open day', () => {
    const today = '2026-10-02';
    expect(isCatchUp(day([], { playable: true }), today)).toBe(true);
    expect(isCatchUp(day([], { playable: false }), today)).toBe(false);
    expect(isCatchUp(day([], { playable: true, day: today }), today)).toBe(
      false,
    );
    expect(
      isCatchUp(
        day([], {
          playable: true,
          solve: { seconds: 60, checks: [], assisted: false },
        } as Partial<MiniArchiveDay>),
        today,
      ),
    ).toBe(false);
  });
});
