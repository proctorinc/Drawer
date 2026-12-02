import { Link } from '@tanstack/react-router';
import { format, parseISO } from 'date-fns';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTableCells } from '@fortawesome/free-solid-svg-icons';
import { isNotFound, useTodayMini } from './api';
import { PuzzleLeaderboard } from './Leaderboard';
import { MiniLoading, MiniMessage } from './MiniMessage';
import PuzzleCard from './PuzzleCard';
import MiniStats from './MiniStats';
import { GridGlyph, SCROLL_END } from './ui';
import { cn } from '@/utils';

/** Before the sync has today's: an empty grid, and the way to an old one */
const NotReady = () => (
  <div className="flex flex-col items-center gap-4 pt-8 text-center">
    <GridGlyph
      shape={['#....', '.....', '.....', '.....', '....#']}
      className="w-28 opacity-40"
    />
    <p className="font-accent font-bold text-3xl">still at the printer</p>
    <Link
      to="/mini/archive"
      aria-label="play an old one"
      className="press inline-flex items-center gap-2 px-4 py-2 bg-white border-2 border-ink rounded-sketch-alt shadow-pencil-sm font-accent font-bold text-lg leading-none hover:-rotate-1"
    >
      <FontAwesomeIcon icon={faTableCells} />
      archive
    </Link>
  </div>
);

/** Today's mini: your go, and everyone's times live */
const MiniPage = () => {
  const today = useTodayMini();

  return (
    // The frame holds still, so the hub scrolls inside it
    <div
      className={cn(
        'flex flex-col gap-5 self-stretch -mx-4 px-4 overflow-y-auto overscroll-contain',
        SCROLL_END,
      )}
    >
      {today.isPending ? (
        <MiniLoading />
      ) : isNotFound(today.error) ? (
        <NotReady />
      ) : today.isError ? (
        <MiniMessage error>{today.error.message}</MiniMessage>
      ) : (
        <>
          <header className="flex items-center gap-3 pt-1">
            {/* Today's date in a crossword square, clue number and all */}
            <span
              aria-hidden
              className="relative grid place-items-center size-12 flex-none bg-butter border-2 border-ink rounded-sketch-alt -rotate-6"
            >
              <span className="absolute top-0.5 left-1 text-[0.6rem] font-bold leading-none">
                1
              </span>
              <b className="font-accent text-3xl leading-none">
                {format(parseISO(today.data.day), 'd')}
              </b>
            </span>
            <div className="flex flex-col gap-0.5">
              <h1 className="font-accent font-bold text-[2rem] leading-none">
                <span className="highlight [--hl:var(--color-butter)]">
                  daily
                </span>{' '}
                crosswords
              </h1>
              <p className="text-sm text-pencil">
                a new mini every day. race your friends
              </p>
            </div>
          </header>
          <MiniStats />
          <PuzzleCard puzzle={today.data} />
          <PuzzleLeaderboard day={today.data.day} live />
        </>
      )}
    </div>
  );
};

export default MiniPage;
