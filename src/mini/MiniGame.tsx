import { useState } from 'react';
import { useSaveMiniSolve, useTodayMini } from './api';
import { PuzzleLeaderboard } from './Leaderboard';
import { MiniMessage } from './MiniMessage';
import type { FC } from 'react';
import type { MiniPuzzle } from './types';
import MiniCrossword from '@/mini/crossword/MiniCrossword';
import { cn } from '@/utils';

/**
 * A puzzle to play. Once it's solved, the keyboard's room goes to how everyone else
 * did on it: live for today's puzzle, so friends' times turn up as they finish.
 */
export const MiniGame: FC<{ puzzle: MiniPuzzle }> = ({ puzzle }) => {
  const save = useSaveMiniSolve(puzzle.nytDate);
  const isToday = useTodayMini().data?.nytDate === puzzle.nytDate;
  const [solved, setSolved] = useState(puzzle.solve !== null);

  return (
    <div className="flex flex-col gap-3 w-full h-full min-h-0">
      <div
        className={cn('flex flex-col min-h-0', solved ? 'flex-3' : 'flex-1')}
      >
        {/* The board sets itself up once, so a different puzzle needs a fresh one */}
        <MiniCrossword
          key={puzzle.nytDate}
          puzzle={puzzle}
          onSolved={(result) => {
            setSolved(true);
            save.mutate(result);
          }}
        />
      </div>
      {save.isError && (
        <MiniMessage error>
          couldn&apos;t save your time: {save.error.message}
        </MiniMessage>
      )}
      {solved && (
        // The frame holds still, so the times scroll inside their own room
        <div className="flex-2 min-h-0 -mx-4 px-4 overflow-y-auto overscroll-contain border-t-2 border-ink pt-2 animate-rise">
          <PuzzleLeaderboard nytDate={puzzle.nytDate} live={isToday} />
        </div>
      )}
    </div>
  );
};
