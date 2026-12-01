import { Link, useNavigate } from '@tanstack/react-router';
import { formatDay, isNotFound, useTodayMini } from './api';
import { PuzzleLeaderboard, SolveTime } from './Leaderboard';
import { MiniMessage } from './MiniMessage';
import type { FC } from 'react';
import type { MiniPuzzle } from './types';
import Button from '@/components/Button';

/** Play today's, or your time on it once you have */
const YourTurn: FC<{ puzzle: MiniPuzzle }> = ({ puzzle }) => {
  const navigate = useNavigate();
  const toPuzzle = {
    to: '/mini/$nytDate',
    params: { nytDate: puzzle.nytDate },
  } as const;

  if (!puzzle.solve) {
    return (
      <Button className="w-full" onClick={() => navigate(toPuzzle)}>
        play
      </Button>
    );
  }
  return (
    <div className="flex items-center justify-between gap-3 w-full px-4 py-3 bg-butter border-2 border-ink rounded-sketch">
      <span className="leading-tight">
        <span className="block text-sm text-pencil">your time</span>
        <SolveTime
          seconds={puzzle.solve.seconds}
          assisted={puzzle.solve.assisted}
        />
      </span>
      <Link {...toPuzzle} className="font-accent font-bold text-lg underline">
        see your grid
      </Link>
    </div>
  );
};

/** Today's mini (the NYT Mini from 30 days ago): your go, and everyone's times live */
const MiniPage = () => {
  const today = useTodayMini();

  return (
    // The frame holds still, so the hub scrolls inside it
    <div className="flex flex-col gap-5 self-stretch -mx-4 px-4 pb-2 overflow-y-auto overscroll-contain">
      {today.isPending ? (
        <MiniMessage>loading…</MiniMessage>
      ) : isNotFound(today.error) ? (
        <MiniMessage>
          today&apos;s mini isn&apos;t ready yet. check back soon, or play an
          old one.
        </MiniMessage>
      ) : today.isError ? (
        <MiniMessage error>{today.error.message}</MiniMessage>
      ) : (
        <>
          <header className="leading-tight">
            <h1 className="font-accent font-bold text-3xl">
              {formatDay(today.data.playDay)}
            </h1>
            <p className="text-sm text-pencil">
              the nyt mini from {formatDay(today.data.nytDate)}
              {today.data.author && ` · ${today.data.author.toLowerCase()}`}
            </p>
          </header>
          <YourTurn puzzle={today.data} />
          <PuzzleLeaderboard nytDate={today.data.nytDate} live />
        </>
      )}
    </div>
  );
};

export default MiniPage;
