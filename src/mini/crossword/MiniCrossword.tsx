import './crossword.css';
import { useEffect, useState } from 'react';
import { formatTime } from './board';
import { useCrossword } from './useCrossword';
import ClueBar from './ClueBar';
import Grid from './Grid';
import Keyboard from './Keyboard';
import Toolbar from './Toolbar';
import type { FC } from 'react';
import type { MiniCrosswordProps } from '../types';
import { CheckTimeline, ChecksUsed } from '@/mini/checks';
import { RulesModal, hasSeenRules } from '@/mini/Rules';
import Button from '@/components/Button';
import { cn } from '@/utils';

/**
 * Over the blurred grid before you start. The first time in this browser the rules open
 * by themselves; after that they're a tap away under the start button.
 */
const Cover: FC<{ onStart: () => void }> = ({ onStart }) => {
  const [rules, setRules] = useState(() => !hasSeenRules());
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-paper/60 rounded-sketch">
      <p className="font-accent font-bold text-3xl">ready?</p>
      <Button disableLoad onClick={onStart}>
        start
      </Button>
      <button
        type="button"
        onClick={() => setRules(true)}
        className="font-accent font-bold text-lg underline decoration-2 underline-offset-4 cursor-pointer"
      >
        see the rules
      </button>
      {rules && <RulesModal onClose={() => setRules(false)} />}
    </div>
  );
};

/**
 * Kept short, so the page has room under the board for everyone's times: the time, any
 * checks used, and the attempt's line with a mark where each check went
 */
const Finish: FC<{
  seconds: number;
  checks: Array<number>;
  assisted: boolean;
}> = ({ seconds, checks, assisted }) => (
  <div
    role="status"
    className="flex flex-col gap-1 w-full px-3 pt-1.5 pb-1 bg-butter border-2 border-ink rounded-sketch animate-pop"
  >
    <p className="flex items-center justify-center gap-2">
      <b className="font-accent text-2xl leading-none">solved it!</b>
      <span>
        in{' '}
        <b className="font-accent text-xl tabular-nums">
          {formatTime(seconds)}
        </b>
      </span>
      <ChecksUsed checks={checks} assisted={assisted} className="text-base" />
    </p>
    <CheckTimeline seconds={seconds} checks={checks} labels />
  </div>
);

/** The daily mini */
const MiniCrossword: FC<MiniCrosswordProps> = (props) => {
  const {
    layout,
    progress,
    word,
    clock,
    playing,
    solved,
    seconds,
    notQuite,
    checksLeft,
    canCheck,
    dispatch,
    start,
  } = useCrossword(props);
  // Before the start the clues and grid hide, so the clock is fair
  const covered = !solved && !playing;

  // Mid-puzzle, the page asks before you leave (see MiniGame)
  const { onPlayingChange } = props;
  useEffect(() => {
    onPlayingChange?.(playing);
  }, [playing, onPlayingChange]);

  return (
    // Sized to the space it's given: the grid takes whatever height the rest leaves
    <div className="flex flex-col gap-2 w-full h-full min-h-0">
      <Toolbar
        seconds={seconds}
        playing={playing}
        checksLeft={checksLeft}
        canCheck={canCheck}
        onAction={dispatch}
      />
      {solved && (
        <Finish
          seconds={seconds}
          checks={props.puzzle.solve?.checks ?? progress.checks}
          assisted={props.puzzle.solve?.assisted ?? false}
        />
      )}
      <div className="crossword-fit flex-1 min-h-0 grid place-items-center">
        <div
          className="relative"
          // As big as fits both ways, keeping the squares square
          style={{
            width: `min(100cqw, 100cqh * ${layout.width} / ${layout.height})`,
          }}
        >
          <div className={cn(covered && 'blur-sm')}>
            <Grid
              layout={layout}
              progress={progress}
              word={word}
              active={playing}
              onSelect={(cell) => playing && dispatch({ type: 'select', cell })}
            />
          </div>
          {covered && clock === 'ready' && <Cover onStart={start} />}
          {/* Floats over the grid's top edge rather than pushing the grid down */}
          {notQuite && (
            <p
              role="status"
              className="absolute -top-3 inset-x-3 px-3 py-1 bg-blush border-2 border-ink rounded-sketch-alt text-center text-sm shadow-pencil-sm animate-pop pointer-events-none"
            >
              not quite — something&apos;s wrong. keep trying!
            </p>
          )}
        </div>
      </div>
      {!solved && (
        <ClueBar
          className={cn(covered && 'blur-sm')}
          word={word}
          disabled={!playing}
          onStep={(step) => dispatch({ type: 'jumpWord', step })}
          onToggle={() => dispatch({ type: 'toggleDirection' })}
        />
      )}
      {!solved && (
        <Keyboard
          disabled={!playing}
          onKey={dispatch}
          className="hidden max-md:grid pointer-coarse:grid"
        />
      )}
    </div>
  );
};

export default MiniCrossword;
