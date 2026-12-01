import './crossword.css';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBolt } from '@fortawesome/free-solid-svg-icons';
import { formatTime } from './board';
import { useCrossword } from './useCrossword';
import ClueBar from './ClueBar';
import ClueList from './ClueList';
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

const Finish: FC<{ seconds: number; assisted: boolean }> = ({
  seconds,
  assisted,
}) => (
  <div
    role="status"
    className="flex flex-col items-center gap-1 w-full p-4 bg-butter border-2 border-ink rounded-sketch text-center animate-pop"
  >
    <p className="flex items-center gap-2 font-accent font-bold text-3xl leading-none">
      {/* The bolt is for a solve with no checks or reveals */}
      {!assisted && <FontAwesomeIcon icon={faBolt} />}
      solved it!
    </p>
    <p className="text-lg">
      in <b className="font-accent text-2xl">{formatTime(seconds)}</b>
      {assisted && ' — with a little help'}
    </p>
  </div>
);

/** The daily mini, played like the NYT Mini */
const MiniCrossword: FC<MiniCrosswordProps> = (props) => {
  const {
    layout,
    progress,
    word,
    crossing,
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
    // The app is a phone-width column at every screen size, so the board always stacks
    <div className="flex flex-col gap-3 w-full">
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
      {notQuite && (
        <p
          role="status"
          className="w-full px-4 py-2 bg-blush border-2 border-ink rounded-sketch-alt text-center text-lg"
        >
          not quite — something&apos;s wrong. keep trying!
        </p>
      )}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 w-full">
          <div className="relative">
            <div className={cn(covered && 'blur-sm')}>
              <Grid
                layout={layout}
                progress={progress}
                word={word}
                active={playing}
                onSelect={(cell) =>
                  playing && dispatch({ type: 'select', cell })
                }
              />
            </div>
            {covered && <Cover clock={clock} onStart={start} />}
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
        <ClueList
          className={cn(covered && 'blur-sm')}
          layout={layout}
          progress={progress}
          word={word}
          crossing={crossing}
          disabled={!playing}
          onPick={(index) => dispatch({ type: 'goToWord', word: index })}
        />
      </div>
    </div>
  );
};

export default MiniCrossword;
