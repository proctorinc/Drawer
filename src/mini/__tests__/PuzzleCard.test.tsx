import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import PuzzleCard from '../PuzzleCard';
import { fixture } from '../crossword/__tests__/fixture';
import type { ReactNode } from 'react';
import type { MiniPuzzle } from '../types';

vi.mock('@/daily/CountdownTimer', () => ({
  CountDownTimer: () => <span>05:00:00</span>,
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
    className?: string;
  }) => (
    <a
      href={params ? to.replace('$day', params.day) : to}
      aria-label={props['aria-label']}
      className={props.className}
    >
      {children}
    </a>
  ),
}));

afterEach(cleanup);

const today = { ...fixture, day: '2026-12-01' } as MiniPuzzle;

describe('PuzzleCard', () => {
  it('is one link to play it, covering the whole card, with no chips', () => {
    render(<PuzzleCard puzzle={today} />);
    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/mini/2026-12-01',
    ]);
    expect(links[0].className).toContain('after:inset-0');
    expect(screen.getByText('tuesday, december 1st')).toBeTruthy();
    expect(screen.getByText("today's mini")).toBeTruthy();
    expect(screen.queryByText('5×5')).toBeNull();
  });

  it('once solved, opens your grid, with no standings button (they sit below on the home page)', () => {
    render(
      <PuzzleCard
        puzzle={{
          ...today,
          solve: {
            seconds: 47,
            checks: [],
            assisted: false,
            solvedAt: '2026-12-01T10:00:00Z',
          },
        }}
      />,
    );
    expect(
      screen.getAllByRole('link').map((link) => link.getAttribute('href')),
    ).toEqual(['/mini/2026-12-01', '/mini/2026-12-01']);
    expect(screen.queryByRole('link', { name: 'see the standings' })).toBeNull();
    // The grid button sits above the card's own link
    expect(
      screen.getByRole('link', { name: 'view your grid' }).className,
    ).toContain('z-10');
  });

  it('is black all over for the weekly special', () => {
    render(<PuzzleCard puzzle={{ ...today, special: true }} />);
    expect(
      screen.getByRole('region', { name: "today's mini" }).className,
    ).toContain('bg-ink');
    expect(screen.getByText('weekly special')).toBeTruthy();
  });
});
