import { Link, Navigate, useParams } from '@tanstack/react-router';
import {
  formatDay,
  formatSolveTime,
  isNotFound,
  useMini,
  useTodayMini,
} from './api';
import { CheckTimeline, ChecksUsed } from './checks';
import { PuzzleLeaderboard } from './Leaderboard';
import { MiniLoading, MiniMessage } from './MiniMessage';
import { PuzzleLine } from './MiniPlayPage';
import { GridGlyph, PlaySquare, SCROLL_END, Stamp, shapeOf } from './ui';
import type { FC } from 'react';
import type { MiniPuzzle } from './types';
import { cn } from '@/utils';

/**
 * How you did: your time and checks on the puzzle's shape, and the one way back to your
 * finished grid. Before you've solved it, the way in is the play square instead.
 */
const YourResult: FC<{ puzzle: MiniPuzzle }> = ({ puzzle }) => {
  const solve = puzzle.solve;
  const toGrid = { to: '/mini/$day', params: { day: puzzle.day } } as const;
  return (
    <div
      className={cn(
        'flex items-center gap-4 w-full p-3 border-2 border-ink rounded-sketch',
        puzzle.special ? 'bg-ink text-paper' : 'bg-white',
      )}
    >
      <GridGlyph
        shape={shapeOf(puzzle.grid)}
        solved={solve !== null}
        weekend={puzzle.special}
        className="w-20"
      />
      <div className="flex flex-col flex-1 min-w-0 gap-2">
        {solve ? (
          <>
            <Stamp className="self-start">
              {formatSolveTime(solve.seconds)}
              <ChecksUsed
                checks={solve.checks}
                assisted={solve.assisted}
                className="text-current"
              />
            </Stamp>
            <CheckTimeline
              seconds={solve.seconds}
              checks={solve.checks}
              // Its ink line would vanish on the weekly special's dark card
              className={puzzle.special ? '[&_.bg-ink]:bg-paper' : undefined}
            />
          </>
        ) : (
          <p className="font-accent font-bold text-xl">not played yet</p>
        )}
      </div>
      <Link {...toGrid} aria-label={solve ? 'view your grid' : 'play'}>
        <PlaySquare
          kind={solve ? 'view' : 'play'}
          tone={puzzle.special ? 'gold' : 'ink'}
        />
      </Link>
    </div>
  );
};

/**
 * A past day's standings: where a finished mini opens, rather than its grid. Today's
 * live on the home page, so this sends you there.
 */
const MiniStandingsPage = () => {
  const { day } = useParams({ from: '/mini/$day/standings' });
  const mini = useMini(day);
  const isToday = useTodayMini().data?.day === day;

  // Today's standings are the home page
  if (isToday) return <Navigate to="/mini" replace />;

  return (
    // The frame holds still, so the standings scroll inside it
    <div
      className={cn(
        'flex flex-col gap-4 self-stretch -mx-4 px-4 overflow-y-auto overscroll-contain',
        SCROLL_END,
      )}
    >
      {mini.isPending ? (
        <MiniLoading />
      ) : isNotFound(mini.error) ? (
        <MiniMessage>there&apos;s no mini for {formatDay(day)}.</MiniMessage>
      ) : mini.isError ? (
        <MiniMessage error>{mini.error.message}</MiniMessage>
      ) : (
        <>
          <PuzzleLine puzzle={mini.data} />
          <YourResult puzzle={mini.data} />
          <PuzzleLeaderboard day={day} />
        </>
      )}
    </div>
  );
};

export default MiniStandingsPage;
