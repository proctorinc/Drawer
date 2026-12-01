import type { User } from '@/api/Api';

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
  /** You and your joined friends who finished it, best first (as in MiniTimes) */
  players: Array<MiniTime>;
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

// ---- Playing with friends ----
// Late Edition is opt-in: you join it, and you only see friends who have too.

/** GET /crossword/me, and the answer to POST /crossword/join */
export interface MiniMembership {
  joined: boolean;
  joinedAt: string | null;
}

/** Someone's finish on a puzzle: you, or a friend who's joined */
export interface MiniTime {
  /** Their Doodle profile, for the profile pic (UserProfileIcon) */
  user: User;
  seconds: number;
  assisted: boolean;
  solvedAt: string;
}

/**
 * GET /crossword/:nytDate/times: who's finished a puzzle, best first (no-help solves
 * before assisted ones, then fastest, then earliest), and who among you and your
 * joined friends hasn't yet. Polled for today's live leaderboard.
 */
export interface MiniTimes {
  nytDate: string;
  times: Array<MiniTime>;
  waiting: Array<User>;
}

/** GET /crossword/friends: your friends who've joined, by username (you're not in it) */
export interface MiniFriends {
  friends: Array<User>;
}
