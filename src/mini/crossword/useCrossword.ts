import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import {
  buildLayout,
  crossingWord,
  currentWord,
  isFull,
  isSolved,
  play,
  solvedProgress,
  startingProgress,
} from './board';
import type { Action, ArrowKey, Layout, Progress } from './board';
import type { MiniCrosswordProps, MiniPuzzle } from '../types';

/** Before the start button, solving, or paused (by you or by leaving the tab) */
export type Clock = 'ready' | 'running' | 'paused';

const storageKey = (puzzle: MiniPuzzle) => `mini-crossword:${puzzle.nytDate}`;

function loadProgress(puzzle: MiniPuzzle, layout: Layout): Progress | null {
  try {
    const saved = localStorage.getItem(storageKey(puzzle));
    if (!saved) return null;
    const progress = JSON.parse(saved) as Progress;
    return progress.letters.length === layout.solution.length ? progress : null;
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

/** Typing in a text box, or pressing a focused button, isn't meant for the grid */
function isForSomethingElse(event: KeyboardEvent) {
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
    (state: Progress, action: Action) => play(layout, state, action),
    null,
    () =>
      puzzle.solve
        ? solvedProgress(layout, puzzle.solve.seconds, puzzle.solve.assisted)
        : (saved ?? startingProgress(layout)),
  );
  const [clock, setClock] = useState<Clock>(saved ? 'paused' : 'ready');

  const solvedHere = isSolved(layout, progress.letters);
  const solved = puzzle.solve !== null || solvedHere;
  const playing = clock === 'running' && !solved;

  const start = useCallback(() => setClock('running'), []);
  const pause = useCallback(() => setClock('paused'), []);

  // Report the finish once, and drop the saved progress: the server has it now
  const reported = useRef(false);
  useEffect(() => {
    if (puzzle.solve || !solvedHere || reported.current) return;
    reported.current = true;
    saveProgress(puzzle, null);
    onSolved({ seconds: progress.seconds, assisted: progress.assisted });
  }, [puzzle, solvedHere, onSolved, progress]);

  useEffect(() => {
    if (clock !== 'ready' && !solved) saveProgress(puzzle, progress);
  }, [puzzle, progress, clock, solved]);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => dispatch({ type: 'tick' }), 1000);
    return () => clearInterval(timer);
  }, [playing]);

  useEffect(() => {
    if (!playing) return;
    const onVisibilityChange = () => {
      if (document.hidden) pause();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () =>
      document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [playing, pause]);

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
    crossing: crossingWord(layout, progress),
    clock,
    playing,
    solved,
    seconds: puzzle.solve?.seconds ?? progress.seconds,
    notQuite: !solved && isFull(layout, progress.letters),
    dispatch,
    start,
    pause,
  };
}
