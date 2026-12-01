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
    expect(onSolved).toHaveBeenCalledOnce();
    const { seconds, checks, cellTimes } = onSolved.mock.calls[0][0];
    expect({ seconds, checks }).toEqual({ seconds: 3, checks: [] });
    // Every letter went in at 0:03, black squares have no time
    expect(cellTimes).toEqual(
      [...'##BAT#TOWNTIBETORBS#KEY##'].map((square) =>
        square === '#' ? null : 3,
      ),
    );
    expect(screen.getByText('solved it!')).toBeTruthy();
    act(() => vi.advanceTimersByTime(3000));
    type('Q');
    expect(screen.getByLabelText('time').textContent).toBe('0:03');
    expect(onSolved).toHaveBeenCalledOnce();
  });

  it('has no reveal or per-square check, only the three puzzle checks', () => {
    startGame();
    expect(screen.queryByRole('button', { name: /reveal/ })).toBeNull();
    expect(
      screen.getByRole('button', { name: 'check puzzle, 3 of 3 left' }),
    ).toHaveProperty('disabled', true); // nothing filled in to check yet
  });

  it('records when each puzzle check is used, once confirmed in a dialog', () => {
    vi.useFakeTimers();
    const onSolved = startGame();
    act(() => vi.advanceTimersByTime(4000));
    type('X');
    const check = () => screen.getByRole('button', { name: /check puzzle/ });

    // Backing out uses nothing
    fireEvent.click(check());
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    // Keys go nowhere while it's open
    type('Q');
    expect(cell(1, 4).textContent).not.toContain('Q');
    fireEvent.click(screen.getByRole('button', { name: 'not yet' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(check().getAttribute('aria-label')).toBe(
      'check puzzle, 3 of 3 left',
    );

    fireEvent.click(check());
    fireEvent.click(screen.getByRole('button', { name: 'check' }));
    expect(check().getAttribute('aria-label')).toBe(
      'check puzzle, 2 of 3 left',
    );
    // The only letter is checked already: nothing new to check
    expect(check()).toHaveProperty('disabled', true);
    fireEvent.click(cell(1, 3));
    type(answers);
    expect(onSolved).toHaveBeenCalledWith(
      expect.objectContaining({ seconds: 4, checks: [4] }),
    );
  });

  it('shows a finished puzzle filled in, with its recorded time', () => {
    render(
      <MiniCrossword
        puzzle={{
          ...fixture,
          solve: {
            seconds: 95,
            checks: [],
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

  it('picks up where you left off after a refresh, the clock still running', () => {
    vi.useFakeTimers();
    startGame();
    type('BA');
    act(() => vi.advanceTimersByTime(5000));
    cleanup();
    // Away for a minute: no pausing, so that counts
    vi.advanceTimersByTime(60_000);
    render(<MiniCrossword puzzle={fixture} onSolved={vi.fn()} />);
    expect(cell(1, 4).textContent).toContain('A');
    expect(screen.queryByRole('button', { name: 'start' })).toBeNull();
    expect(screen.getByLabelText('time').textContent).toBe('1:05');
    type('T');
    expect(cell(1, 5).textContent).toContain('T');
  });

  it("has no pause: the clock runs on while the tab's hidden", () => {
    vi.useFakeTimers();
    startGame();
    expect(screen.queryByRole('button', { name: /pause|resume/ })).toBeNull();
    Object.defineProperty(document, 'hidden', {
      value: true,
      configurable: true,
    });
    fireEvent(document, new Event('visibilitychange'));
    act(() => vi.advanceTimersByTime(30_000));
    expect(screen.getByLabelText('time').textContent).toBe('0:30');
    Object.defineProperty(document, 'hidden', {
      value: false,
      configurable: true,
    });
  });

  it('opens the rules by itself before the first puzzle only, then on request', () => {
    render(<MiniCrossword puzzle={fixture} onSolved={vi.fn()} />);
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText('the clock never stops')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'next page' }));
    expect(screen.getByText('fill it in')).toBeTruthy();
    // Just playing: the checks are the last page, nothing about the rest of the app
    fireEvent.click(screen.getByRole('button', { name: 'next page' }));
    expect(screen.getByText("three checks, that's all")).toBeTruthy();
    expect(screen.getByRole('button', { name: 'got it' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'close how to play' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    cleanup();

    render(<MiniCrossword puzzle={fixture} onSolved={vi.fn()} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'see the rules' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('says when it starts and stops running', () => {
    const onPlayingChange = vi.fn();
    render(
      <MiniCrossword
        puzzle={fixture}
        onSolved={vi.fn()}
        onPlayingChange={onPlayingChange}
      />,
    );
    expect(onPlayingChange).toHaveBeenLastCalledWith(false);
    fireEvent.click(screen.getByRole('button', { name: 'start' }));
    expect(onPlayingChange).toHaveBeenLastCalledWith(true);
    // The cursor starts on 1 across, so the answers fill the grid in order
    type(answers);
    expect(onPlayingChange).toHaveBeenLastCalledWith(false);
  });
});
