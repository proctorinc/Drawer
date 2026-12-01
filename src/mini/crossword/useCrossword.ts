import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import {
  MAX_CHECKS,
  buildLayout,
  canCheckPuzzle,
  cellTimes,
  currentWord,
  isFull,
  isSolved,
  play,
  solvedProgress,
  startingProgress,
} from './board';
import type { Action, ArrowKey, Layout, Progress } from './board';
import type { MiniCrosswordProps, MiniPuzzle } from '../types';

/**
 * Before the start button, or running. There's no pausing: once you start, the clock is
 * wall time until you finish, even while you're on another page or the tab is shut.
 */
export type Clock = 'ready' | 'running';

const storageKey = (puzzle: MiniPuzzle) => `mini-crossword:${puzzle.day}`;

function loadProgress(puzzle: MiniPuzzle, layout: Layout): Progress | null {
  try {
    const saved = localStorage.getItem(storageKey(puzzle));
    if (!saved) return null;
    let progress = JSON.parse(saved) as Progress;
    if (progress.letters.length !== layout.solution.length) return null;
    // Saved while the clock could still pause: it runs on from the time it showed
    if (typeof progress.startedAt !== 'number') {
      progress = {
        ...progress,
        startedAt: Date.now() - progress.seconds * 1000,
      };
    }
    // Saved before checks were limited: keep the letters, but a reveal no longer locks
    if (!Array.isArray(progress.checks)) {
      return {
        ...progress,
        checks: [],
        marks: progress.marks.map((mark) => (mark === 'checked' ? mark : null)),
      };
    }
    return progress;
  } catch {
    return null;
  }
}

function saveProgress(puzzle: MiniPuzzle, progress: Progress | null) {
  try {
    if (progress) {
      localStorage.setItem(storageKey(puzzle), JSON.stringify(progress));
    } else {
      localStorage.removeItem(storageKey(puzzle));
    }
  } catch {
    // Private mode or full storage: the solve just won't survive a refresh
  }
}

const arrowKeys: Record<string, ArrowKey> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

/** The action a physical key stands for, if any */
function actionForKey(event: KeyboardEvent): Action | null {
  if (/^[a-z]$/i.test(event.key)) return { type: 'letter', letter: event.key };
  if (event.key in arrowKeys)
    return { type: 'arrow', key: arrowKeys[event.key] };
  switch (event.key) {
    case 'Backspace':
    case 'Delete':
      return { type: 'backspace' };
    case 'Tab':
    case 'Enter':
      return { type: 'jumpWord', step: event.shiftKey ? -1 : 1 };
    case ' ':
      return { type: 'toggleDirection' };
  }
  return null;
}

/**
 * Typing in a text box, pressing a focused button, or anything while a dialog's open (the
 * check's "use a check?", the rules) isn't meant for the grid
 */
function isForSomethingElse(event: KeyboardEvent) {
  if (document.querySelector('[aria-modal="true"]')) return true;
  const target = event.target as HTMLElement | null;
  if (!target) return false;
  if (
    target.isContentEditable ||
    /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)
  ) {
    return true;
  }
  return (
    target.tagName === 'BUTTON' && (event.key === ' ' || event.key === 'Enter')
  );
}

/** The mini crossword's state: the grid, the clock, saving, the keyboard and the finish */
export function useCrossword({ puzzle, onSolved }: MiniCrosswordProps) {
  const layout = useMemo(() => buildLayout(puzzle), [puzzle]);
  const [saved] = useState(() => loadProgress(puzzle, layout));
  const [progress, dispatch] = useReducer(
    (state: Progress, action: Action | { type: 'start'; at: number }) =>
      action.type === 'start'
        ? { ...state, startedAt: state.startedAt ?? action.at }
        : play(layout, state, action),
    null,
    () =>
      puzzle.solve
        ? solvedProgress(layout, puzzle.solve.seconds, puzzle.solve.checks)
        : (saved ?? startingProgress(layout)),
  );
  // Started before (another visit, a refresh): it's been running all along
  const [clock, setClock] = useState<Clock>(saved ? 'running' : 'ready');

  const solvedHere = isSolved(layout, progress.letters);
  const solved = puzzle.solve !== null || solvedHere;
  const playing = clock === 'running' && !solved;

  const start = useCallback(() => {
    dispatch({ type: 'start', at: Date.now() });
    setClock('running');
  }, []);

  // Report the finish once, and drop the saved progress: the server has it now
  const reported = useRef(false);
  useEffect(() => {
    if (puzzle.solve || !solvedHere || reported.current) return;
    reported.current = true;
    saveProgress(puzzle, null);
    onSolved({
      seconds: progress.seconds,
      checks: progress.checks,
      cellTimes: cellTimes(layout, progress),
    });
  }, [puzzle, solvedHere, onSolved, progress]);

  useEffect(() => {
    if (clock !== 'ready' && !solved) saveProgress(puzzle, progress);
  }, [puzzle, progress, clock, solved]);

  // The clock reads the wall: checked often, so it's right the moment you come back to a
  // tab the browser has been throttling
  const startedAt = progress.startedAt;
  useEffect(() => {
    if (!playing || startedAt === undefined) return;
    const tick = () =>
      dispatch({
        type: 'tick',
        seconds: Math.max(0, Math.floor((Date.now() - startedAt) / 1000)),
      });
    tick();
    const timer = setInterval(tick, 250);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [playing, startedAt]);

  useEffect(() => {
    if (!playing) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isForSomethingElse(event)) return;
      const action = actionForKey(event);
      if (!action) return;
      event.preventDefault();
      dispatch(action);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [playing]);

  return {
    layout,
    progress,
    word: currentWord(layout, progress),
    clock,
    playing,
    solved,
    seconds: puzzle.solve?.seconds ?? progress.seconds,
    notQuite: !solved && isFull(layout, progress.letters),
    checksLeft: MAX_CHECKS - progress.checks.length,
    canCheck: playing && canCheckPuzzle(layout, progress),
    dispatch,
    start,
  };
}
