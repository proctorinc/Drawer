// The mini crossword's rules, as pure functions: where the words are, where the cursor
// goes when you type or press a key, and what check, reveal and clear do.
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

/** wrong: checked and wrong. checked: checked and right, so locked. revealed: given away, so locked */
export type Mark = 'wrong' | 'checked' | 'revealed';

/** Everything about a solve in progress, as saved between visits */
export interface Progress {
  /** Per cell, '' when empty */
  letters: Array<string>;
  marks: Array<Mark | null>;
  cursor: number;
  direction: Direction;
  seconds: number;
  assisted: boolean;
  autocheck: boolean;
}

export type Scope = 'square' | 'word' | 'puzzle';
export type ClearScope = 'incomplete' | 'word' | 'puzzle' | 'timer';
export type ArrowKey = 'up' | 'down' | 'left' | 'right';

export type Action =
  | { type: 'letter'; letter: string }
  | { type: 'backspace' }
  | { type: 'arrow'; key: ArrowKey }
  | { type: 'select'; cell: number }
  | { type: 'toggleDirection' }
  | { type: 'jumpWord'; step: 1 | -1 }
  | { type: 'goToWord'; word: number }
  | { type: 'check'; scope: Scope }
  | { type: 'reveal'; scope: Scope }
  | { type: 'clear'; scope: ClearScope }
  | { type: 'autocheck'; on: boolean }
  | { type: 'tick' };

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

/** The word crossing the cursor the other way */
export const crossingWord = (layout: Layout, progress: Progress) =>
  wordAt(layout, progress.cursor, otherDirection(progress.direction));

export const isLocked = (progress: Progress, cell: number) =>
  progress.marks[cell] === 'checked' || progress.marks[cell] === 'revealed';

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
    assisted: false,
    autocheck: false,
  };
}

/** A finished grid, for a puzzle you've already solved */
export function solvedProgress(
  layout: Layout,
  seconds: number,
  assisted: boolean,
): Progress {
  return {
    ...startingProgress(layout),
    letters: layout.solution.map((letter) => (letter === '#' ? '' : letter)),
    seconds,
    assisted,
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
 * Fills the square and moves on like the NYT: to the word's next empty square (wrapping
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
    const letters = replaceAt(progress.letters, cursor, letter);
    const mark = progress.autocheck
      ? checkedMark(layout, letters, cursor)
      : null;
    next = {
      ...progress,
      letters,
      marks: replaceAt(progress.marks, cursor, mark),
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

function cellsIn(layout: Layout, progress: Progress, scope: Scope) {
  switch (scope) {
    case 'square':
      return [progress.cursor];
    case 'word':
      return currentWord(layout, progress)?.cells ?? [];
    case 'puzzle':
      return whiteCells(layout);
  }
}

function check(layout: Layout, progress: Progress, cells: Array<number>) {
  const marks = [...progress.marks];
  for (const cell of cells) {
    if (!isLocked(progress, cell)) {
      marks[cell] = checkedMark(layout, progress.letters, cell);
    }
  }
  return { ...progress, marks, assisted: true };
}

function reveal(layout: Layout, progress: Progress, cells: Array<number>) {
  const letters = [...progress.letters];
  const marks = [...progress.marks];
  for (const cell of cells) {
    if (letters[cell] !== layout.solution[cell]) {
      letters[cell] = layout.solution[cell];
      marks[cell] = 'revealed';
    }
  }
  return { ...progress, letters, marks, assisted: true };
}

/**
 * Clearing the puzzle wipes everything. Clearing a word, or the incomplete words, spares
 * locked squares, and "incomplete" spares any square in a finished word too.
 */
function clear(layout: Layout, progress: Progress, scope: ClearScope) {
  if (scope === 'puzzle' || scope === 'timer') {
    const fresh = startingProgress(layout);
    return {
      ...progress,
      letters: fresh.letters,
      marks: fresh.marks,
      seconds: scope === 'timer' ? 0 : progress.seconds,
    };
  }
  const inFilledWord = (cell: number) =>
    (['across', 'down'] as const).some((direction) => {
      const word = wordAt(layout, cell, direction);
      return word && isWordFilled(word, progress.letters);
    });
  const cells =
    scope === 'word'
      ? cellsIn(layout, progress, 'word')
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

/** The game's reducer: every key, click and menu pick goes through here */
export function play(
  layout: Layout,
  progress: Progress,
  action: Action,
): Progress {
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
    case 'check':
      return check(layout, progress, cellsIn(layout, progress, action.scope));
    case 'reveal':
      return reveal(layout, progress, cellsIn(layout, progress, action.scope));
    case 'clear':
      return clear(layout, progress, action.scope);
    case 'autocheck':
      return action.on
        ? { ...check(layout, progress, whiteCells(layout)), autocheck: true }
        : { ...progress, autocheck: false };
    case 'tick':
      return { ...progress, seconds: progress.seconds + 1 };
  }
}
