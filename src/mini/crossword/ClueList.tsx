import { isWordFilled } from './board';
import type { FC } from 'react';
import type { Direction } from '../types';
import type { Layout, Progress, Word } from './board';
import { cn } from '@/utils';

type Props = {
  layout: Layout;
  progress: Progress;
  word: Word | undefined;
  crossing: Word | undefined;
  disabled: boolean;
  onPick: (wordIndex: number) => void;
  className?: string;
};

/** Every clue, across and down: yours in sky, the crossing one edged in sky, finished ones greyed */
const ClueList: FC<Props> = ({
  layout,
  progress,
  word,
  crossing,
  disabled,
  onPick,
  className,
}) => {
  const column = (direction: Direction) => (
    <section className="flex flex-col gap-1 min-w-0">
      <h3 className="font-accent font-bold text-xl border-b-2 border-ink">
        {direction}
      </h3>
      <ol className="flex flex-col">
        {layout.words.map((w, index) =>
          w.clue.direction !== direction ? null : (
            <li key={index}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onPick(index)}
                className={cn(
                  'flex gap-2 w-full px-2 py-1 text-left leading-snug border-l-4 border-transparent rounded-sketch-alt cursor-pointer disabled:cursor-default',
                  isWordFilled(w, progress.letters) && 'text-pencil',
                  !disabled && w === crossing && 'border-sky',
                  !disabled &&
                    w === word &&
                    'bg-sky text-ink border-transparent',
                )}
              >
                <b className="font-accent w-5 flex-none text-right">
                  {w.clue.number}
                </b>
                <span>{w.clue.text}</span>
              </button>
            </li>
          ),
        )}
      </ol>
    </section>
  );
  return (
    <div className={cn('grid grid-cols-2 gap-4 w-full', className)}>
      {column('across')}
      {column('down')}
    </div>
  );
};

export default ClueList;
