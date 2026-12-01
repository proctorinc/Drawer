// The mini crossword's rules, as pure functions: where the words are, where the cursor
// goes when you type or press a key, and what a puzzle check and clear do.
// Cells are flat indices into the grid: row * width + col.

import type { Direction, MiniClue, MiniPuzzle } from '../types';

export interface Word {
  clue: MiniClue;
  cells: Array<number>;
}

export interface Layout {
  width: number;
  height: number;
  /** The answer letter per cell, '#' for a black square */
  solution: Array<string>;
  /** The clue number printed in each cell's corner */
  numbers: Array<number | null>;
  /** In clue order: across first, then down */
  words: Array<Word>;
  /** Per direction, the index into `words` of the word through each cell, or -1 */
  wordIndex: Record<Direction, Array<number>>;
}

/** wrong: checked and wrong. checked: checked and right, so locked */
export type Mark = 'wrong' | 'checked';

/** The only help: a few checks of the whole grid. Every one counts against your solve. */
export const MAX_CHECKS = 3;

/** Everything about a solve in progress, as saved between visits */
export interface Progress {
  /** Per cell, '' when empty */
  letters: Array<string>;
  marks: Array<Mark | null>;
  cursor: number;
  direction: Direction;
  seconds: number;
  /**
   * When you hit start, in epoch ms. The clock is wall time from here: it never pauses,
   * and keeps running while you're away, so seconds is worked out from it, not counted.
   */
  startedAt?: number;
  /** The clock's seconds at each puzzle check used, in order */
  checks: Array<number>;
  /**
   * Per cell, the clock's seconds when its current letter went in (null when empty). A
   * letter that's changed gets a new time, so once solved these are when each square's
   * answer went in for good: the heatmap of hard squares is built from them.
   */
  letterAt?: Array<number | null>;
}

export type ClearScope = 'incomplete' | 'word' | 'puzzle';
export type ArrowKey = 'up' | 'down' | 'left' | 'right';

export type Action =
  | { type: 'letter'; letter: string }
  | { type: 'backspace' }
  | { type: 'arrow'; key: ArrowKey }
  | { type: 'select'; cell: number }
  | { type: 'toggleDirection' }
  | { type: 'jumpWord'; step: 1 | -1 }
  | { type: 'goToWord'; word: number }
  | { type: 'checkPuzzle' }
  | { type: 'clear'; scope: ClearScope }
  /** The clock reads seconds since startedAt */
  | { type: 'tick'; seconds: number };

export function buildLayout(puzzle: MiniPuzzle): Layout {
  const { width, height } = puzzle;
  const solution = puzzle.grid.join('').split('');
  const numbers: Array<number | null> = solution.map(() => null);
  const wordIndex = {
    across: solution.map(() => -1),
    down: solution.map(() => -1),
  };
  const words = puzzle.clues.map((clue, index) => {
    const start = clue.row * width + clue.col;
    const step = clue.direction === 'across' ? 1 : width;
    const cells = Array.from(
      { length: clue.length },
      (_, i) => start + i * step,
    );
    numbers[start] = clue.number;
    for (const cell of cells) wordIndex[clue.direction][cell] = index;
    return { clue, cells };
  });
  return { width, height, solution, numbers, words, wordIndex };
}

export const isBlack = (layout: Layout, cell: number) =>
  layout.solution[cell] === '#';

const whiteCells = (layout: Layout) =>
  layout.solution.flatMap((letter, cell) => (letter === '#' ? [] : [cell]));

/** A copy of the list with one item swapped */
const replaceAt = <T>(items: Array<T>, index: number, value: T) =>
  items.map((item, i) => (i === index ? value : item));

const otherDirection = (direction: Direction): Direction =>
  direction === 'across' ? 'down' : 'across';

export function wordAt(
  layout: Layout,
  cell: number,
  direction: Direction,
): Word | undefined {
  return layout.words[layout.wordIndex[direction][cell]];
}

/** The word under the cursor */
export const currentWord = (layout: Layout, progress: Progress) =>
  wordAt(layout, progress.cursor, progress.direction);

export const isLocked = (progress: Progress, cell: number) =>
  progress.marks[cell] === 'checked';

export const isWordFilled = (word: Word, letters: Array<string>) =>
  word.cells.every((cell) => letters[cell] !== '');

export const isFull = (layout: Layout, letters: Array<string>) =>
  whiteCells(layout).every((cell) => letters[cell] !== '');

export const isSolved = (layout: Layout, letters: Array<string>) =>
  whiteCells(layout).every((cell) => letters[cell] === layout.solution[cell]);

/** 75 → "1:15" */
export function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

export function startingProgress(layout: Layout): Progress {
  const first = layout.words[0];
  return {
    letters: layout.solution.map(() => ''),
    marks: layout.solution.map(() => null),
    cursor: first.cells[0],
    direction: first.clue.direction,
    seconds: 0,
    checks: [],
  };
}

/** A finished grid, for a puzzle you've already solved */
export function solvedProgress(
  layout: Layout,
  seconds: number,
  checks: Array<number>,
): Progress {
  return {
    ...startingProgress(layout),
    letters: layout.solution.map((letter) => (letter === '#' ? '' : letter)),
    seconds,
    checks,
  };
}

/** Moves the cursor, keeping the direction unless the cell has no word that way */
function moveTo(
  layout: Layout,
  progress: Progress,
  cell: number,
  direction = progress.direction,
): Progress {
  const usable = wordAt(layout, cell, direction)
    ? direction
    : otherDirection(direction);
  return { ...progress, cursor: cell, direction: usable };
}

function toggleDirection(layout: Layout, progress: Progress): Progress {
  const other = otherDirection(progress.direction);
  return wordAt(layout, progress.cursor, other)
    ? { ...progress, direction: other }
    : progress;
}

/** Clicking the selected square flips the direction; any other square selects it */
function select(layout: Layout, progress: Progress, cell: number): Progress {
  if (isBlack(layout, cell)) return progress;
  return cell === progress.cursor
    ? toggleDirection(layout, progress)
    : moveTo(layout, progress, cell);
}

const arrowSteps: Record<ArrowKey, [number, number]> = {
  up: [-1, 0],
  down: [1, 0],
  left: [0, -1],
  right: [0, 1],
};

/** An arrow across the current direction turns to face it first; along it, it moves */
function arrow(layout: Layout, progress: Progress, key: ArrowKey): Progress {
  const axis: Direction = key === 'left' || key === 'right' ? 'across' : 'down';
  if (axis !== progress.direction && wordAt(layout, progress.cursor, axis)) {
    return { ...progress, direction: axis };
  }
  const [dRow, dCol] = arrowSteps[key];
  let row = Math.floor(progress.cursor / layout.width) + dRow;
  let col = (progress.cursor % layout.width) + dCol;
  // Hop over black squares to the next white one, stopping at the edge
  while (row >= 0 && row < layout.height && col >= 0 && col < layout.width) {
    const cell = row * layout.width + col;
    if (!isBlack(layout, cell)) return moveTo(layout, progress, cell, axis);
    row += dRow;
    col += dCol;
  }
  return progress;
}

const firstEmpty = (word: Word, letters: Array<string>) =>
  word.cells.find((cell) => letters[cell] === '');

/** Puts the cursor in a word: on its first empty square, or its first square when it's full */
function goToWord(layout: Layout, progress: Progress, index: number) {
  const word = layout.words[index];
  const cell = firstEmpty(word, progress.letters) ?? word.cells[0];
  return { ...progress, cursor: cell, direction: word.clue.direction };
}

/** On to the next (or previous) word with an empty square, or simply the next word once the grid is full */
function jumpWord(layout: Layout, progress: Progress, step: 1 | -1): Progress {
  const count = layout.words.length;
  const from = layout.wordIndex[progress.direction][progress.cursor];
  const indexAt = (offset: number) => (from + step * offset + count) % count;
  for (let offset = 1; offset <= count; offset++) {
    const index = indexAt(offset);
    if (!isWordFilled(layout.words[index], progress.letters)) {
      return goToWord(layout, progress, index);
    }
  }
  return goToWord(layout, progress, indexAt(1));
}

/** The mark a letter earns when it's checked, or none for an empty square */
function checkedMark(layout: Layout, letters: Array<string>, cell: number) {
  if (letters[cell] === '') return null;
  return letters[cell] === layout.solution[cell] ? 'checked' : 'wrong';
}

/**
 * Fills the square and moves on: to the word's next empty square (wrapping
 * round), or, once the word is done, to the next word with an empty square. Editing a word
 * that was already full just steps along it.
 */
function typeLetter(
  layout: Layout,
  progress: Progress,
  letter: string,
): Progress {
  const { cursor } = progress;
  const word = currentWord(layout, progress);
  if (!word) return progress;
  const wasFull = isWordFilled(word, progress.letters);

  let next = progress;
  if (!isLocked(progress, cursor)) {
    next = {
      ...progress,
      letters: replaceAt(progress.letters, cursor, letter),
      marks: replaceAt(progress.marks, cursor, null),
    };
  }

  const position = word.cells.indexOf(cursor);
  const ahead = [
    ...word.cells.slice(position + 1),
    ...word.cells.slice(0, position),
  ];
  const empty = ahead.find((cell) => next.letters[cell] === '');
  if (empty !== undefined) return { ...next, cursor: empty };
  // Once the grid is full, stay in the word (stopping at its end) so a fix can follow
  const gridFull = isFull(layout, next.letters);
  if ((wasFull || gridFull) && position < word.cells.length - 1) {
    return { ...next, cursor: word.cells[position + 1] };
  }
  if (gridFull) return next;
  return jumpWord(layout, next, 1);
}

/** Clears the square; on an empty square, steps back first and clears that one */
function backspace(layout: Layout, progress: Progress): Progress {
  const clearAt = (p: Progress, cell: number): Progress =>
    isLocked(p, cell)
      ? p
      : {
          ...p,
          letters: replaceAt(p.letters, cell, ''),
          marks: replaceAt(p.marks, cell, null),
        };

  const { cursor } = progress;
  if (progress.letters[cursor] !== '' && !isLocked(progress, cursor)) {
    return clearAt(progress, cursor);
  }
  const word = currentWord(layout, progress);
  if (!word) return progress;
  const position = word.cells.indexOf(cursor);
  if (position > 0) {
    const back = word.cells[position - 1];
    return clearAt({ ...progress, cursor: back }, back);
  }
  // At the start of a word: back to the end of the previous one
  const count = layout.words.length;
  const previous =
    layout.words[
      (layout.wordIndex[progress.direction][cursor] - 1 + count) % count
    ];
  const back = previous.cells[previous.cells.length - 1];
  return clearAt(
    { ...progress, cursor: back, direction: previous.clue.direction },
    back,
  );
}

/**
 * Letters a puzzle check would tell you something about: filled in and not marked yet.
 * A wrong mark stays until you type over it, so an unchanged wrong letter isn't new.
 */
const uncheckedLetters = (layout: Layout, progress: Progress) =>
  whiteCells(layout).filter(
    (cell) => progress.letters[cell] !== '' && progress.marks[cell] === null,
  );

/** Whether a puzzle check is yours to use: one left, and something new to check */
export const canCheckPuzzle = (layout: Layout, progress: Progress) =>
  progress.checks.length < MAX_CHECKS &&
  uncheckedLetters(layout, progress).length > 0;

/**
 * Checks every filled square: right ones lock, wrong ones get slashed. Uses up one of
 * the checks, noting when on the clock.
 */
function checkPuzzle(layout: Layout, progress: Progress): Progress {
  if (!canCheckPuzzle(layout, progress)) return progress;
  const marks = [...progress.marks];
  for (const cell of uncheckedLetters(layout, progress)) {
    marks[cell] = checkedMark(layout, progress.letters, cell);
  }
  return {
    ...progress,
    marks,
    checks: [...progress.checks, progress.seconds],
  };
}

/**
 * Clearing the puzzle wipes the letters (not the clock or the checks used). Clearing a
 * word, or the incomplete words, spares locked squares, and "incomplete" spares any square
 * in a finished word too.
 */
function clear(layout: Layout, progress: Progress, scope: ClearScope) {
  if (scope === 'puzzle') {
    const fresh = startingProgress(layout);
    return { ...progress, letters: fresh.letters, marks: fresh.marks };
  }
  const inFilledWord = (cell: number) =>
    (['across', 'down'] as const).some((direction) => {
      const word = wordAt(layout, cell, direction);
      return word && isWordFilled(word, progress.letters);
    });
  const cells =
    scope === 'word'
      ? (currentWord(layout, progress)?.cells ?? [])
      : whiteCells(layout).filter((cell) => !inFilledWord(cell));
  const letters = [...progress.letters];
  const marks = [...progress.marks];
  for (const cell of cells) {
    if (!isLocked(progress, cell)) {
      letters[cell] = '';
      marks[cell] = null;
    }
  }
  return { ...progress, letters, marks };
}

/** The game's reducer: every key, click and button goes through here */
/**
 * Plays an action, then stamps the time on any square whose letter it changed. Typing the
 * same letter over itself isn't a change, so it keeps its first time.
 */
export function play(
  layout: Layout,
  progress: Progress,
  action: Action,
): Progress {
  const next = move(layout, progress, action);
  if (next.letters === progress.letters) return next;
  const before = progress.letterAt ?? progress.letters.map(() => null);
  const letterAt = next.letters.map((letter, cell) =>
    letter === progress.letters[cell]
      ? (before[cell] ?? null)
      : letter
        ? progress.seconds
        : null,
  );
  return { ...next, letterAt };
}

/**
 * When each square's answer went in, for the solve's heatmap: null for black squares.
 * Undefined if any square's time is missing (letters typed before times were kept).
 */
export function cellTimes(
  layout: Layout,
  progress: Progress,
): Array<number | null> | undefined {
  const times = layout.solution.map((answer, cell) =>
    answer === '#' ? null : (progress.letterAt?.[cell] ?? undefined),
  );
  return times.includes(undefined)
    ? undefined
    : (times as Array<number | null>);
}

function move(layout: Layout, progress: Progress, action: Action): Progress {
  switch (action.type) {
    case 'letter':
      return typeLetter(layout, progress, action.letter.toUpperCase());
    case 'backspace':
      return backspace(layout, progress);
    case 'arrow':
      return arrow(layout, progress, action.key);
    case 'select':
      return select(layout, progress, action.cell);
    case 'toggleDirection':
      return toggleDirection(layout, progress);
    case 'jumpWord':
      return jumpWord(layout, progress, action.step);
    case 'goToWord':
      return goToWord(layout, progress, action.word);
    case 'checkPuzzle':
      return checkPuzzle(layout, progress);
    case 'clear':
      return clear(layout, progress, action.scope);
    case 'tick':
      // Never backwards, and the same state when nothing changed, so it doesn't re-render
      return action.seconds > progress.seconds
        ? { ...progress, seconds: action.seconds }
        : progress;
  }
}
