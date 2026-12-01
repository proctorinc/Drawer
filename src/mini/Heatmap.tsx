import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faFire } from '@fortawesome/free-solid-svg-icons';
import type { CSSProperties, FC } from 'react';
import type { MiniHeatmap, MiniPuzzle } from './types';
import { cn } from '@/utils';

/** "4s", "1:05" */
const formatWait = (seconds: number) =>
  seconds < 60
    ? `${Math.round(seconds)}s`
    : `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;

/**
 * The solved grid, each square shaded by how long players paused before getting it: the
 * hotter, the harder. Shades are relative to this puzzle's slowest square, so every
 * puzzle shows its own hard spots. Tapping a square picks its word (see MiniSolvedView).
 */
export const HeatGrid: FC<{
  puzzle: MiniPuzzle;
  /** Shades for the squares; all white until it's loaded */
  heatmap?: MiniHeatmap;
  /** The picked word's squares, and the square picked in it */
  word?: Array<number>;
  cursor?: number;
  onSelect?: (cell: number) => void;
}> = ({ puzzle, heatmap, word = [], cursor, onSelect }) => {
  const letters = puzzle.grid.join('').split('');
  const waits = heatmap?.waits ?? letters.map(() => null);
  const slowest = Math.max(0, ...waits.map((wait) => wait ?? 0));
  const hardest = slowest > 0 ? waits.indexOf(slowest) : -1;

  return (
    <div className="flex flex-col items-center gap-2 w-full">
      <div
        // No text selection on a double tap
        className="grid gap-px w-full max-w-72 bg-ink border-2 border-ink rounded-sketch overflow-hidden select-none"
        style={{
          gridTemplateColumns: `repeat(${puzzle.width}, minmax(0, 1fr))`,
        }}
      >
        {letters.map((letter, cell) => {
          if (letter === '#')
            return <span key={cell} className="aspect-square bg-ink" />;
          const wait = waits[cell];
          const heat = wait === null || slowest === 0 ? 0 : wait / slowest;
          return (
            <button
              type="button"
              key={cell}
              tabIndex={onSelect ? 0 : -1}
              onClick={() => onSelect?.(cell)}
              // Picking a square never scrolls: don't let the press focus it (a focused
              // button gets scrolled into view)
              onMouseDown={(event) => event.preventDefault()}
              title={
                wait === null ? undefined : `${formatWait(wait)} on average`
              }
              aria-label={`${letter}${wait === null ? '' : `, ${formatWait(wait)} on average`}`}
              aria-pressed={onSelect ? cell === cursor : undefined}
              className={cn(
                'relative grid place-items-center aspect-square font-accent font-bold text-xl',
                onSelect ? 'cursor-pointer' : 'cursor-default',
                // The picked word ringed in blue, the picked square in ink
                word.includes(cell) && 'shadow-[inset_0_0_0_3px_#2f5fb3]',
                cell === cursor && 'shadow-[inset_0_0_0_3px_var(--color-ink)]',
              )}
              style={
                {
                  // White for a square everyone got at once, up to coral for the slowest
                  backgroundColor: `color-mix(in oklab, var(--color-coral) ${Math.round(heat * 85)}%, white)`,
                } as CSSProperties
              }
            >
              {letter}
              {cell === hardest && (
                <FontAwesomeIcon
                  icon={faFire}
                  aria-label="the hardest square"
                  className="absolute top-0.5 right-0.5 text-[0.6rem] text-ink"
                />
              )}
            </button>
          );
        })}
      </div>
      {heatmap && (
        <div className="flex items-center gap-2 w-full max-w-72 text-xs text-pencil">
          <span>quick</span>
          <span
            aria-hidden
            className="flex-1 h-2 border border-ink rounded-full"
            style={{
              background:
                'linear-gradient(to right, white, color-mix(in oklab, var(--color-coral) 85%, white))',
            }}
          />
          <span>{slowest > 0 ? formatWait(slowest) : 'slow'}</span>
        </div>
      )}
    </div>
  );
};
