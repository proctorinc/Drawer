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
  /**
   * The second on the clock at each puzzle check used (at most 3), in order. None is a
   * perfect solve.
   */
  checks: Array<number>;
  /** From before checks were limited: had unlimited checks and reveals */
  assisted: boolean;
  solvedAt: string;
}

export type MiniPuzzle = {
  /** The day it's the daily mini, YYYY-MM-DD; the puzzle's id */
  day: string;
  /** The week's big one (see SPECIAL_NAME) */
  special: boolean;
  width: number;
  height: number;
  /** One string per row: an uppercase letter per square, '#' for a black square */
  grid: Array<string>;
  /** Across clues first, each list in number order */
  clues: Array<MiniClue>;
  /** Your finish, or null before you've solved it */
  solve: MiniSolve | null;
  /** Still open to play: only today's and yesterday's are */
  playable: boolean;
} & MiniDetails;

/**
 * What tells puzzles apart: the AI writes them from the clues after the scrape, since
 * puzzles come without titles. All '' until then; none of them give an answer away.
 */
export interface MiniDetails {
  /** A short headline, lowercase */
  title: string;
  /** The puzzle's theme, if it has one */
  theme: string;
  emoji: string;
}

export interface MiniArchiveDay extends MiniDetails {
  day: string;
  special: boolean;
  width: number;
  height: number;
  /** The grid's black squares, '#', and '.' for the rest: no letters */
  shape: Array<string>;
  solve: MiniSolve | null;
  /**
   * You and your joined friends who finished it, best first (as in MiniTimes). Empty
   * until you've finished it too: then finished has who has, by username, with no times.
   */
  players: Array<MiniTime>;
  finished: Array<User>;
  /** Still open to play (today's or yesterday's). Once over, its times are open to all */
  playable: boolean;
}

export interface MiniArchive {
  /** Today's puzzle's day: the archive runs up to and including it */
  today: string;
  days: Array<MiniArchiveDay>;
}

export interface MiniCrosswordProps {
  puzzle: MiniPuzzle;
  /** Called once when the grid is filled in correctly */
  onSolved: (result: MiniSolveResult) => void;
  /** Told whenever the clock starts or stops running: started, or solved */
  onPlayingChange?: (playing: boolean) => void;
}

/** POST /crossword/:day/solve */
export interface MiniSolveResult {
  seconds: number;
  checks: Array<number>;
  /**
   * Per cell, the clock's seconds when its answer went in for good (null for black
   * squares), for the heatmap. Left out for a solve begun before times were kept.
   */
  cellTimes?: Array<number | null>;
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
  checks: Array<number>;
  assisted: boolean;
  solvedAt: string;
}

/**
 * GET /crossword/:day/times: who's finished a puzzle, best first (fastest; on the
 * same time, fewer checks, then old unlimited-help solves; then earliest), and who among you and your
 * joined friends hasn't yet. Polled for today's live leaderboard.
 */
export interface MiniTimes {
  day: string;
  /**
   * You haven't finished it yet, so no times and no order: just who has (finished, by
   * username) and who hasn't (waiting). The server holds the times back.
   */
  locked: boolean;
  times: Array<MiniTime>;
  finished: Array<User>;
  waiting: Array<User>;
}

/**
 * GET /crossword/:day/heatmap, once you've solved it: across everyone who has (not just
 * friends), how long they paused before each square's answer went in for good. Long waits
 * are the hard squares.
 */
export interface MiniHeatmap {
  day: string;
  solvers: number;
  /** Average seconds per cell, null for black squares (and squares nobody timed) */
  waits: Array<number | null>;
}

/** GET /crossword/stats: how you've done, for the top of the front page */
export interface MiniStats {
  solved: number;
  /** Finished with no checks */
  clean: number;
  /** Days in a row, up to today (or yesterday, while today's is still to play) */
  streak: number;
  bestStreak: number;
  bestSeconds: number | null;
  averageSeconds: number | null;
  /** 1st, 2nd and 3rd places among you and joined friends (only days a friend played too) */
  places: [number, number, number];
}

/** GET /crossword/friends: your friends who've joined, by username (you're not in it) */
export interface MiniFriends {
  friends: Array<User>;
}
