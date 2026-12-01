// The mini crossword's shared shapes: what the API sends (server/internal/handlers/crossword.handler.go)
// and what the <MiniCrossword> board takes (src/mini/crossword/MiniCrossword.tsx).

export type Direction = 'across' | 'down';

export interface MiniClue {
  direction: Direction;
  number: number;
  text: string;
  /** Where the word starts, 0-based */
  row: number;
  col: number;
  length: number;
}

export interface MiniSolve {
  seconds: number;
  /** Checked or revealed something on the way */
  assisted: boolean;
  solvedAt: string;
}

export interface MiniPuzzle {
  /** The NYT date it first ran, YYYY-MM-DD; the puzzle's id */
  nytDate: string;
  /** The day it's the daily mini here (nytDate + 30 days) */
  playDay: string;
  width: number;
  height: number;
  /** One string per row: an uppercase letter per square, '#' for a black square */
  grid: Array<string>;
  /** Across clues first, each list in number order */
  clues: Array<MiniClue>;
  author: string;
  /** Your finish, or null before you've solved it */
  solve: MiniSolve | null;
}

export interface MiniArchiveDay {
  nytDate: string;
  playDay: string;
  width: number;
  height: number;
  solve: MiniSolve | null;
}

export interface MiniArchive {
  /** Today's puzzle's NYT date: the archive runs up to and including it */
  today: string;
  days: Array<MiniArchiveDay>;
}

export interface MiniCrosswordProps {
  puzzle: MiniPuzzle;
  /** Called once when the grid is filled in correctly */
  onSolved: (result: { seconds: number; assisted: boolean }) => void;
}
