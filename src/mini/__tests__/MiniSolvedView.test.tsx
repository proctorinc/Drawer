import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import MiniSolvedView from '../MiniSolvedView';
import { fixture } from '../crossword/__tests__/fixture';
import type { ReactNode } from 'react';
import type * as Api from '../api';

vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal<typeof Api>()),
  useMiniHeatmap: () => ({
    data: undefined,
    isPending: true,
    isError: false,
  }),
  useTodayMini: () => ({ data: { day: '2026-12-01' } }),
}));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="#">{children}</a>,
}));

afterEach(cleanup);

const solved = {
  ...fixture,
  solve: {
    seconds: 95,
    checks: [40],
    assisted: false,
    solvedAt: '2026-11-30T10:00:00Z',
  },
};

describe('MiniSolvedView', () => {
  it('shows every clue and no keyboard or standings, only a link to them', () => {
    render(<MiniSolvedView puzzle={solved} />);
    for (const clue of fixture.clues) {
      expect(screen.getAllByText(clue.text).length).toBeGreaterThan(0);
    }
    expect(screen.queryByRole('button', { name: 'Q' })).toBeNull();
    expect(screen.getByText('standings')).toBeTruthy();
    expect(screen.queryByText('still to play')).toBeNull();
  });

  it('pairs a tapped square with its clue, turning on a second tap', () => {
    render(<MiniSolvedView puzzle={solved} />);
    // 1 across starts at row 0, column 2: BAT
    const pressed = () =>
      screen
        .getAllByRole('button', { pressed: true })
        .map((button) => button.textContent);
    expect(pressed()).toContain(`1${fixture.clues[0].text}`);

    // The T of BAT: once picks it across, twice turns to its down word
    const t = screen.getAllByRole('button', { name: /^T/ })[0];
    fireEvent.click(t);
    fireEvent.click(t);
    const down = fixture.clues.find(
      (clue) => clue.direction === 'down' && clue.row === 0 && clue.col === 4,
    )!;
    expect(pressed()).toContain(`${down.number}${down.text}`);
  });
});
