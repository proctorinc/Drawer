import { useState } from 'react';
import { useBlocker } from '@tanstack/react-router';
import { useSaveMiniSolve } from './api';
import { MiniMessage } from './MiniMessage';
import { useReportPlaying } from './playing';
import type { FC } from 'react';
import type { MiniPuzzle } from './types';
import { useConfirm } from '@/components/Confirm';
import MiniCrossword from '@/mini/crossword/MiniCrossword';

/**
 * While the clock's running, leaving asks first: there's no pausing, so the time keeps
 * going while you're away. In-app links and the back button get the app's own dialog;
 * closing or reloading the tab gets the browser's.
 */
const useAskBeforeLeaving = (playing: boolean) => {
  const confirm = useConfirm();
  useBlocker({
    disabled: !playing,
    enableBeforeUnload: () => playing,
    shouldBlockFn: async () =>
      !(await confirm({
        title: 'leave mid-puzzle?',
        message:
          "your clock keeps running while you're gone. it only stops when you finish.",
        confirmLabel: 'leave',
        cancelLabel: 'keep solving',
      })),
  });
};

/**
 * A puzzle to play. Once the solve's saved, the puzzle comes back finished and the page
 * swaps to the look-back view (MiniSolvedView): heat, clues, and a way to the standings.
 */
export const MiniGame: FC<{ puzzle: MiniPuzzle }> = ({ puzzle }) => {
  const save = useSaveMiniSolve(puzzle.day);
  const [playing, setPlaying] = useState(false);
  useAskBeforeLeaving(playing);
  useReportPlaying(playing);

  return (
    // The keyboard doesn't scroll, so it stays clear of the bottom bar while that's up
    <div className="flex flex-col gap-3 w-full h-full min-h-0 pb-[var(--nav-room,0px)]">
      <div className="flex flex-col flex-1 min-h-0">
        {/* The board sets itself up once, so a different puzzle needs a fresh one */}
        <MiniCrossword
          key={puzzle.day}
          puzzle={puzzle}
          onPlayingChange={setPlaying}
          onSolved={(result) => save.mutate(result)}
        />
      </div>
      {save.isError && (
        <MiniMessage error>
          couldn&apos;t save your time: {save.error.message}
        </MiniMessage>
      )}
    </div>
  );
};
