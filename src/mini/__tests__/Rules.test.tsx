import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { RulesModal } from '../Rules';

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** Lets each step's timer fire and React schedule the next before moving on */
const wait = (...steps: Array<number>) => {
  for (const ms of steps) act(() => vi.advanceTimersByTime(ms));
};

/** The demo grid's letters, in square order */
const gridLetters = () =>
  screen
    .getAllByRole('button', { name: /^square / })
    .map((square) => square.textContent)
    .join('');

describe('RulesModal', () => {
  it('fills its grid in by itself, holds it, then starts over', () => {
    render(<RulesModal onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'next page' }));
    expect(screen.getByText('fill it in')).toBeTruthy();
    expect(gridLetters()).toBe('');

    // A blank to start, then a letter a step
    wait(700, 330, 330);
    expect(gridLetters()).toBe('CAT');
    wait(330, 330, 330, 330, 330);
    expect(gridLetters()).toBe('CATOREWE');
    // The pause at the end, then blank again
    wait(330, 2000);
    expect(gridLetters()).toBe('CATOREWE');
    wait(200);
    expect(gridLetters()).toBe('');
  });

  it('taps check, then crosses out the wrong letters, over and over', () => {
    render(<RulesModal onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'page 3' }));
    expect(screen.queryAllByLabelText('wrong')).toHaveLength(0);
    // No second tap to confirm in the demo: one tap and it checks
    expect(screen.queryByText('sure?')).toBeNull();
    wait(1400);
    expect(screen.getAllByLabelText('wrong')).toHaveLength(2);
    wait(2800);
    expect(screen.queryAllByLabelText('wrong')).toHaveLength(0);
  });
});
