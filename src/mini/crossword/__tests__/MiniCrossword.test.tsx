import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MiniCrossword from '../MiniCrossword';
import { fixture } from './fixture';

const type = (text: string) => {
  for (const key of text) fireEvent.keyDown(window, { key });
};

const cell = (row: number, col: number) =>
  screen.getByRole('button', {
    name: new RegExp(`^row ${row} column ${col}\\b`),
  });

const startGame = (onSolved = vi.fn()) => {
  render(<MiniCrossword puzzle={fixture} onSolved={onSolved} />);
  fireEvent.click(screen.getByRole('button', { name: 'start' }));
  return onSolved;
};

/** Every across answer, in order: fills the whole grid */
const answers = 'BATTOWNTIBETORBSKEY';

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('MiniCrossword', () => {
  it('waits for start, then types into the selected word', () => {
    render(<MiniCrossword puzzle={fixture} onSolved={vi.fn()} />);
    type('B');
    expect(cell(1, 3).textContent).not.toContain('B');

    fireEvent.click(screen.getByRole('button', { name: 'start' }));
    expect(
      screen.getByText('bat clue', { selector: 'button > span > span' }),
    ).toBeTruthy();
    type('BAT');
    expect(cell(1, 3).textContent).toContain('B');
    expect(cell(1, 5).textContent).toContain('T');
    // On to 4A, whose square is now the selected one
    expect(cell(2, 2).getAttribute('aria-pressed')).toBe('true');
  });

  it('flips direction when the selected square is clicked again', () => {
    startGame();
    fireEvent.click(cell(1, 3));
    expect(
      screen.getByText('bobby clue', { selector: 'button > span > span' }),
    ).toBeTruthy();
  });

  it('says "not quite" on a full grid with a wrong letter', () => {
    const onSolved = startGame();
    type('X' + answers.slice(1));
    expect(screen.getByText(/not quite/)).toBeTruthy();
    expect(onSolved).not.toHaveBeenCalled();
  });

  it('reports the solve once with the time, and stops taking input', () => {
    vi.useFakeTimers();
    const onSolved = startGame();
    act(() => vi.advanceTimersByTime(3000));
    type(answers);
    expect(onSolved).toHaveBeenCalledExactlyOnceWith({
      seconds: 3,
      assisted: false,
    });
    expect(screen.getByText('solved it!')).toBeTruthy();
    act(() => vi.advanceTimersByTime(3000));
    type('Q');
    expect(screen.getByLabelText('time').textContent).toBe('0:03');
    expect(onSolved).toHaveBeenCalledOnce();
  });

  it('counts a reveal as assisted', () => {
    const onSolved = startGame();
    fireEvent.click(screen.getByRole('button', { name: /reveal/ }));
    fireEvent.click(screen.getByRole('button', { name: 'puzzle' }));
    expect(onSolved).toHaveBeenCalledWith({ seconds: 0, assisted: true });
  });

  it('shows a finished puzzle filled in, with its recorded time', () => {
    render(
      <MiniCrossword
        puzzle={{
          ...fixture,
          solve: {
            seconds: 95,
            assisted: false,
            solvedAt: '2026-11-30T10:00:00Z',
          },
        }}
        onSolved={vi.fn()}
      />,
    );
    expect(cell(3, 1).textContent).toContain('T');
    expect(screen.getByLabelText('time').textContent).toBe('1:35');
    expect(screen.queryByRole('button', { name: 'start' })).toBeNull();
  });

  it('picks up where you left off after a refresh, paused', () => {
    startGame();
    type('BA');
    cleanup();
    render(<MiniCrossword puzzle={fixture} onSolved={vi.fn()} />);
    expect(cell(1, 4).textContent).toContain('A');
    fireEvent.click(screen.getAllByRole('button', { name: 'resume' })[0]);
    type('T');
    expect(cell(1, 5).textContent).toContain('T');
  });

  it('pauses when the tab is hidden', () => {
    startGame();
    Object.defineProperty(document, 'hidden', {
      value: true,
      configurable: true,
    });
    fireEvent(document, new Event('visibilitychange'));
    expect(screen.getByText('paused')).toBeTruthy();
    Object.defineProperty(document, 'hidden', {
      value: false,
      configurable: true,
    });
  });
});
