import { describe, expect, it } from 'vitest';
import {
  buildLayout,
  currentWord,
  formatTime,
  isFull,
  isSolved,
  play,
  solvedProgress,
  startingProgress,
} from '../board';
import { fixture, puzzleFromGrid } from './fixture';
import type { Action, Progress } from '../board';

// ##BAT   cells  0  1  2  3  4
// #TOWN          5  6  7  8  9
// TIBET         10 11 12 13 14
// ORBS#         15 16 17 18 19
// KEY##         20 21 22 23 24
const layout = buildLayout(fixture);

const run = (progress: Progress, ...actions: Array<Action>) =>
  actions.reduce((p, action) => play(layout, p, action), progress);

const typed = (progress: Progress, text: string) =>
  run(
    progress,
    ...[...text].map((letter) => ({ type: 'letter', letter }) as const),
  );

/** The grid's letters as rows, '.' for empty and '#' for black */
const rows = (progress: Progress) =>
  layout.solution
    .map((answer, cell) =>
      answer === '#' ? '#' : progress.letters[cell] || '.',
    )
    .join('')
    .match(/.{5}/g);

const start = startingProgress(layout);
const at = (cursor: number, direction: Progress['direction'] = 'across') => ({
  ...start,
  cursor,
  direction,
});

describe('buildLayout', () => {
  it('numbers the word starts and maps each cell to its words', () => {
    expect(layout.numbers.filter((n) => n !== null)).toEqual([
      1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(layout.numbers[6]).toBe(4);
    expect(currentWord(layout, at(12))?.clue.number).toBe(5);
    expect(currentWord(layout, at(12, 'down'))?.cells).toEqual([
      2, 7, 12, 17, 22,
    ]);
  });

  it('handles grids that are not 5x5', () => {
    const wide = buildLayout(
      puzzleFromGrid(['ABCDEF', 'GHIJKL', 'MNOPQR', 'STUVWX']),
    );
    expect(wide.words).toHaveLength(10);
    expect(wide.words[9].cells).toEqual([5, 11, 17, 23]);
  });
});

describe('selecting', () => {
  it('starts on the first across square', () => {
    expect(start).toMatchObject({ cursor: 2, direction: 'across' });
  });

  it('toggles direction when the selected square is clicked again', () => {
    expect(run(start, { type: 'select', cell: 2 }).direction).toBe('down');
  });

  it('keeps the direction on a new square unless it has no word that way', () => {
    expect(run(start, { type: 'select', cell: 12 })).toMatchObject({
      cursor: 12,
      direction: 'across',
    });
    // AB / C#: nothing runs down through B
    const corner = buildLayout(puzzleFromGrid(['AB', 'C#']));
    const down = { ...startingProgress(corner), direction: 'down' as const };
    expect(play(corner, down, { type: 'select', cell: 1 }).direction).toBe(
      'across',
    );
  });

  it('ignores black squares', () => {
    expect(run(start, { type: 'select', cell: 0 })).toBe(start);
  });
});

describe('typing', () => {
  it('fills the word and jumps to the next word', () => {
    const p = typed(start, 'BAT');
    expect(rows(p)?.[0]).toBe('##BAT');
    expect(p).toMatchObject({ cursor: 6, direction: 'across' });
  });

  it('skips filled squares and wraps to the empty ones in the word', () => {
    let p = typed(at(12), 'B'); // TI B ET
    p = run(p, { type: 'select', cell: 10 });
    p = typed(p, 'TI');
    expect(p.cursor).toBe(13);
    p = typed(p, 'ET');
    expect(rows(p)?.[2]).toBe('TIBET');
    expect(p.cursor).toBe(15); // ORBS
  });

  it('steps along a full word when correcting it', () => {
    let p = typed(start, 'BAT');
    p = run(p, { type: 'select', cell: 2 });
    expect(typed(p, 'X').cursor).toBe(3);
  });

  it('skips past words that are already full', () => {
    let p = typed(at(6), 'TOWN'); // now on TIBET
    p = run(p, { type: 'select', cell: 2 });
    p = typed(p, 'BAT');
    expect(p.cursor).toBe(10);
  });

  it('stays at the end of the word when it fills the last empty square', () => {
    let p = typed(start, 'BATTOWNTIBETORBSKE'); // all but the last square
    p = typed(p, 'X');
    expect(isFull(layout, p.letters)).toBe(true);
    expect(p.cursor).toBe(22);
    p = run(p, { type: 'backspace' }, { type: 'letter', letter: 'Y' });
    expect(isSolved(layout, p.letters)).toBe(true);
  });

  it('does not overwrite locked squares', () => {
    let p = run(start, { type: 'reveal', scope: 'square' });
    p = typed(p, 'X');
    expect(p.letters[2]).toBe('B');
    expect(p.cursor).toBe(3);
  });

  it('marks letters as you go with autocheck on', () => {
    let p = run(start, { type: 'autocheck', on: true });
    p = typed(p, 'BX');
    expect(p.marks.slice(2, 4)).toEqual(['checked', 'wrong']);
    expect(p.assisted).toBe(true);
  });
});

describe('backspace', () => {
  it('clears the square, then steps back on an empty one', () => {
    let p = typed(at(6), 'TO'); // cursor on 8
    p = run(p, { type: 'backspace' });
    expect(p).toMatchObject({ cursor: 7 });
    expect(p.letters[7]).toBe('');
    p = run(p, { type: 'backspace' });
    expect(p.cursor).toBe(6);
    expect(p.letters[6]).toBe('');
  });

  it('goes back to the end of the previous word from the start of one', () => {
    const p = run(at(6), { type: 'backspace' });
    expect(p).toMatchObject({ cursor: 4, direction: 'across' });
  });
});

describe('arrows', () => {
  it('turns to face a perpendicular arrow before moving', () => {
    const p = run(at(12), { type: 'arrow', key: 'down' });
    expect(p).toMatchObject({ cursor: 12, direction: 'down' });
    expect(run(p, { type: 'arrow', key: 'down' }).cursor).toBe(17);
  });

  it('hops over black squares and stops at the edge', () => {
    expect(run(at(6), { type: 'arrow', key: 'left' }).cursor).toBe(6);
    expect(run(at(9, 'down'), { type: 'arrow', key: 'down' }).cursor).toBe(14);
    expect(run(at(14, 'down'), { type: 'arrow', key: 'down' }).cursor).toBe(14);
  });
});

describe('word jumps', () => {
  it('tabs through words in clue order, across then down, wrapping round', () => {
    expect(run(at(22), { type: 'jumpWord', step: 1 })).toMatchObject({
      cursor: 2,
      direction: 'down',
    });
    expect(run(at(2), { type: 'jumpWord', step: -1 })).toMatchObject({
      cursor: 10,
      direction: 'down',
    });
  });

  it('lands on the first empty square of a clicked clue', () => {
    const p = run(typed(start, 'B'), { type: 'goToWord', word: 5 });
    expect(p).toMatchObject({ cursor: 7, direction: 'down' });
  });
});

describe('check, reveal and clear', () => {
  const guessed = typed(at(10), 'TIGER'); // TIBET: the G and R are wrong

  it('checks a word: right letters lock, wrong ones are marked', () => {
    const p = run(
      guessed,
      { type: 'select', cell: 10 },
      { type: 'check', scope: 'word' },
    );
    expect(p.marks.slice(10, 15)).toEqual([
      'checked',
      'checked',
      'wrong',
      'checked',
      'wrong',
    ]);
    expect(p.assisted).toBe(true);
  });

  it('leaves empty squares alone when checking', () => {
    expect(
      run(start, { type: 'check', scope: 'puzzle' }).marks.every(
        (m) => m === null,
      ),
    ).toBe(true);
  });

  it('typing over a wrong letter clears its mark', () => {
    let p = run(
      guessed,
      { type: 'select', cell: 12 },
      { type: 'check', scope: 'square' },
    );
    expect(p.marks[12]).toBe('wrong');
    p = typed(p, 'B');
    expect(p.marks[12]).toBeNull();
  });

  it('reveals only what is wrong or missing', () => {
    const p = run(
      guessed,
      { type: 'select', cell: 10 },
      { type: 'reveal', scope: 'word' },
    );
    expect(rows(p)?.[2]).toBe('TIBET');
    expect(p.marks.slice(10, 15)).toEqual([
      null,
      null,
      'revealed',
      null,
      'revealed',
    ]);
  });

  it('reveals the puzzle into a solve', () => {
    const p = run(start, { type: 'reveal', scope: 'puzzle' });
    expect(isSolved(layout, p.letters)).toBe(true);
    expect(p.assisted).toBe(true);
  });

  it('clears incomplete words but keeps full ones and locked squares', () => {
    let p = typed(start, 'BAT');
    p = typed(run(p, { type: 'select', cell: 10 }), 'TI');
    p = run(
      p,
      { type: 'select', cell: 11 },
      { type: 'check', scope: 'square' },
    );
    p = run(p, { type: 'clear', scope: 'incomplete' });
    expect(rows(p)?.slice(0, 3)).toEqual(['##BAT', '#....', '.I...']);
  });

  it('clears the puzzle and the timer', () => {
    const p = run(
      { ...typed(start, 'BAT'), seconds: 40 },
      { type: 'clear', scope: 'puzzle' },
    );
    expect(p.letters.every((l) => l === '')).toBe(true);
    expect(p.seconds).toBe(40);
    expect(run(p, { type: 'clear', scope: 'timer' }).seconds).toBe(0);
  });
});

describe('solving', () => {
  it('is solved only when every letter is right', () => {
    const solved = solvedProgress(layout, 30, false);
    expect(isSolved(layout, solved.letters)).toBe(true);
    const wrong = {
      ...solved,
      letters: solved.letters.map((l, i) => (i === 2 ? 'X' : l)),
    };
    expect(isFull(layout, wrong.letters)).toBe(true);
    expect(isSolved(layout, wrong.letters)).toBe(false);
  });

  it('formats times as m:ss', () => {
    expect(formatTime(5)).toBe('0:05');
    expect(formatTime(75)).toBe('1:15');
    expect(formatTime(600)).toBe('10:00');
  });
});
