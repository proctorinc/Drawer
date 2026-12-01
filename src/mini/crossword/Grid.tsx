import type { CSSProperties, FC } from 'react';
import type { Layout, Progress, Word } from './board';
import { cn } from '@/utils';

type Props = {
  layout: Layout;
  progress: Progress;
  word: Word | undefined;
  /** Highlight the cursor and its word */
  active: boolean;
  onSelect: (cell: number) => void;
};

/** The squares: numbers in the corners, the cursor in butter, its word in sky */
const Grid: FC<Props> = ({ layout, progress, word, active, onSelect }) => (
  <div
    className="crossword-grid grid gap-px w-full bg-ink border-2 border-ink rounded-sketch overflow-hidden select-none"
    style={
      {
        gridTemplateColumns: `repeat(${layout.width}, minmax(0, 1fr))`,
        '--cols': layout.width,
      } as CSSProperties
    }
  >
    {layout.solution.map((answer, cell) => {
      const row = Math.floor(cell / layout.width) + 1;
      const col = (cell % layout.width) + 1;
      if (answer === '#') {
        return <div key={cell} className="aspect-square bg-ink" />;
      }
      const letter = progress.letters[cell];
      const mark = progress.marks[cell];
      const number = layout.numbers[cell];
      return (
        <div
          key={cell}
          role="button"
          aria-label={`row ${row} column ${col}${letter ? `, ${letter}` : ''}`}
          aria-pressed={active && cell === progress.cursor}
          onClick={() => onSelect(cell)}
          className={cn(
            'relative grid place-items-center aspect-square bg-white cursor-pointer',
            active && word?.cells.includes(cell) && 'bg-sky',
            active && cell === progress.cursor && 'bg-butter',
          )}
        >
          {number !== null && (
            <span className="crossword-number absolute top-[4%] left-[6%] leading-none font-accent text-ink">
              {number}
            </span>
          )}
          <span
            className={cn(
              'crossword-letter leading-none font-accent font-bold text-ink',
              mark === 'checked' && 'text-[#2f5fb3]',
            )}
          >
            {letter}
          </span>
          {mark === 'wrong' && (
            <svg
              aria-label="wrong"
              viewBox="0 0 10 10"
              className="absolute inset-0 size-full pointer-events-none"
            >
              <line
                x1="0.5"
                y1="9.5"
                x2="9.5"
                y2="0.5"
                className="stroke-coral"
                strokeWidth="0.7"
                strokeLinecap="round"
              />
            </svg>
          )}
          {mark === 'revealed' && (
            <span
              aria-label="revealed"
              className="absolute top-0 right-0 size-[28%] bg-coral [clip-path:polygon(0_0,100%_0,100%_100%)]"
            />
          )}
        </div>
      );
    })}
  </div>
);

export default Grid;
