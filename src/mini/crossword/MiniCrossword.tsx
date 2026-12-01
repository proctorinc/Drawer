import './crossword.css';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBolt } from '@fortawesome/free-solid-svg-icons';
import { formatTime } from './board';
import { useCrossword } from './useCrossword';
import ClueBar from './ClueBar';
import Grid from './Grid';
import Keyboard from './Keyboard';
import Toolbar from './Toolbar';
import type { FC } from 'react';
import type { Clock } from './useCrossword';
import type { MiniCrosswordProps } from '../types';
import Button from '@/components/Button';
import { cn } from '@/utils';

/** Over the blurred grid before you start and while paused */
const Cover: FC<{ clock: Clock; onStart: () => void }> = ({
  clock,
  onStart,
}) => (
  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-paper/60 rounded-sketch">
    <p className="font-accent font-bold text-3xl">
      {clock === 'ready' ? 'ready?' : 'paused'}
    </p>
    <Button onClick={onStart}>{clock === 'ready' ? 'start' : 'resume'}</Button>
  </div>
);

/** One line, so the page has room under the board for everyone's times */
const Finish: FC<{ seconds: number; assisted: boolean }> = ({
  seconds,
  assisted,
}) => (
  <p
    role="status"
    className="flex items-center justify-center gap-2 w-full px-3 py-1.5 bg-butter border-2 border-ink rounded-sketch animate-pop"
  >
    {/* The bolt is for a solve with no checks or reveals */}
    {!assisted && <FontAwesomeIcon icon={faBolt} />}
    <b className="font-accent text-2xl leading-none">solved it!</b>
    <span>
      in <b className="font-accent text-xl">{formatTime(seconds)}</b>
      {assisted && ' with a little help'}
    </span>
  </p>
);

/** The daily mini, played like the NYT Mini */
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
    dispatch,
    start,
    pause,
  } = useCrossword(props);
  // Before the start and while paused the clues and grid hide, so the clock is fair
  const covered = !solved && !playing;

  return (
    // Sized to the space it's given: the grid takes whatever height the rest leaves
    <div className="flex flex-col gap-2 w-full h-full min-h-0">
      <Toolbar
        seconds={seconds}
        playing={playing}
        canResume={!solved && clock === 'paused'}
        autocheck={progress.autocheck}
        onPause={pause}
        onResume={start}
        onAction={dispatch}
      />
      {solved && <Finish seconds={seconds} assisted={progress.assisted} />}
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
          {covered && <Cover clock={clock} onStart={start} />}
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
          className="hidden max-md:flex pointer-coarse:flex"
        />
      )}
    </div>
  );
};

export default MiniCrossword;
