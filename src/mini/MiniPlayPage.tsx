import { Link, useParams } from '@tanstack/react-router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faLock, faStar, faTrophy } from '@fortawesome/free-solid-svg-icons';
import { formatDay, isNotFound, useMini } from './api';
import { SPECIAL_NAME } from './brand';
import { MiniGame } from './MiniGame';
import MiniSolvedView from './MiniSolvedView';
import { GridGlyph, shapeOf } from './ui';
import { MiniLoading, MiniMessage } from './MiniMessage';
import { headline } from './PuzzleCard';
import type { FC } from 'react';
import type { MiniPuzzle } from './types';
import { cn } from '@/utils';

/** One line naming a puzzle: its headline and day (over a day's standings) */
export const PuzzleLine: FC<{ puzzle: MiniPuzzle }> = ({ puzzle }) => {
  const weekend = puzzle.special;
  return (
    <div
      className={cn(
        'flex items-center gap-2 w-full min-w-0 pb-2 mb-2 border-b',
        weekend ? 'border-ink' : 'border-line',
      )}
    >
      {weekend && (
        <span
          title={SPECIAL_NAME}
          className="grid place-items-center size-6 flex-none bg-gold text-ink border-2 border-ink rounded-full text-xs"
        >
          <FontAwesomeIcon icon={faStar} />
          <span className="sr-only">{SPECIAL_NAME}</span>
        </span>
      )}
      <h1 className="flex-1 min-w-0 truncate font-accent font-bold text-lg leading-tight">
        {puzzle.emoji && <span aria-hidden>{puzzle.emoji} </span>}
        {headline(puzzle)}
      </h1>
      <span className="flex-none text-sm text-pencil">
        {formatDay(puzzle.day)}
      </span>
    </div>
  );
};

/**
 * A day that's over and you never played: only today's and yesterday's can be played, so
 * all that's left is seeing how everyone else did.
 */
const Closed: FC<{ puzzle: MiniPuzzle }> = ({ puzzle }) => (
  <div className="flex flex-col items-center gap-4 pt-8 text-center">
    <GridGlyph
      shape={shapeOf(puzzle.grid)}
      weekend={puzzle.special}
      className="w-28 opacity-50"
    />
    <p className="flex items-center gap-2 font-accent font-bold text-3xl">
      <FontAwesomeIcon icon={faLock} className="text-xl text-pencil" />
      this one&apos;s over
    </p>
    <p className="text-pencil">
      only today&apos;s and yesterday&apos;s can be played
    </p>
    <Link
      to="/mini/$day/standings"
      params={{ day: puzzle.day }}
      className="press flex items-center gap-2 px-4 py-2 bg-white border-2 border-ink rounded-sketch-alt shadow-pencil-sm font-accent font-bold text-xl"
    >
      <FontAwesomeIcon icon={faTrophy} className="text-base" />
      see who won
    </Link>
  </div>
);

/** One mini from the archive */
const MiniPlayPage = () => {
  const { day } = useParams({ from: '/mini/$day' });
  const mini = useMini(day);

  return (
    <>
      {mini.isPending ? (
        <MiniLoading />
      ) : isNotFound(mini.error) ? (
        <MiniMessage>there&apos;s no mini for {formatDay(day)}.</MiniMessage>
      ) : mini.isError ? (
        <MiniMessage error>{mini.error.message}</MiniMessage>
      ) : // Finished, it's a look back (heat and clues); over and unplayed, it's closed;
      // otherwise the board. The day's in the masthead (see LateEditionShell).
      mini.data.solve ? (
        <MiniSolvedView puzzle={mini.data} />
      ) : !mini.data.playable ? (
        <Closed puzzle={mini.data} />
      ) : (
        <MiniGame key={day} puzzle={mini.data} />
      )}
    </>
  );
};

export default MiniPlayPage;
