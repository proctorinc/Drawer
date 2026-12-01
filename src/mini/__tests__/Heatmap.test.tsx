import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { HeatGrid } from '../Heatmap';
import type { MiniPuzzle } from '../types';

afterEach(cleanup);

const puzzle = {
  day: '2026-12-01',
  width: 2,
  height: 2,
  grid: ['AB', 'C#'],
} as MiniPuzzle;

describe('HeatGrid', () => {
  it('shades each square by its wait and marks the slowest', () => {
    render(
      <HeatGrid
        puzzle={puzzle}
        heatmap={{ day: '2026-12-01', solvers: 3, waits: [2, 20, 75, null] }}
      />,
    );
    expect(screen.getByLabelText('A, 2s on average')).toBeTruthy();
    const hardest = screen.getByLabelText('C, 1:15 on average');
    expect(hardest.style.backgroundColor).toContain('85%');
    expect(
      hardest.querySelector('[aria-label="the hardest square"]'),
    ).toBeTruthy();
    // The scale tops out at this puzzle's slowest
    expect(screen.getByText('1:15')).toBeTruthy();
  });
});
