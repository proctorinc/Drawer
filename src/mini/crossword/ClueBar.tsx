import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faChevronLeft,
  faChevronRight,
} from '@fortawesome/free-solid-svg-icons';
import { useLayoutEffect, useRef, useState } from 'react';
import type { FC } from 'react';
import type { Word } from './board';
import type { MiniClue } from '../types';
import { cn } from '@/utils';

/** "1A", "4D" */
export const clueLabel = (clue: MiniClue) =>
  `${clue.number}${clue.direction === 'across' ? 'A' : 'D'}`;

type Props = {
  word: Word | undefined;
  disabled: boolean;
  onStep: (step: 1 | -1) => void;
  onToggle: () => void;
  className?: string;
};

/**
 * The clue's text, at the biggest size that fits the bar's three lines. The bar never
 * changes height, so the grid above it never moves; the odd long clue (the longest NYT
 * Minis' run past a hundred characters) just sets smaller.
 */
const FittedClue: FC<{ text: string }> = ({ text }) => {
  const ref = useRef<HTMLSpanElement>(null);
  const [small, setSmall] = useState(false);

  // Each clue mounts afresh (the bar keys it), so this measures it at the regular size
  // once, before it's painted, and drops a size only if it spills
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && el.scrollHeight > el.clientHeight + 1) setSmall(true);
  }, []);

  return (
    <span
      ref={ref}
      className={cn(
        'max-h-full overflow-hidden leading-snug',
        small ? 'text-sm' : 'text-base',
      )}
    >
      {text}
    </span>
  );
};

/** The clue you're on, with arrows to the previous and next ones; tap it to turn */
const ClueBar: FC<Props> = ({
  word,
  disabled,
  onStep,
  onToggle,
  className,
}) => {
  const arrow =
    'grid place-items-center w-10 self-stretch text-lg cursor-pointer disabled:cursor-default disabled:text-pencil';
  return (
    <div
      className={cn(
        'flex flex-none items-stretch w-full bg-sky border-2 border-ink rounded-sketch-alt',
        className,
      )}
    >
      <button
        type="button"
        aria-label="previous clue"
        className={arrow}
        disabled={disabled}
        onClick={() => onStep(-1)}
      >
        <FontAwesomeIcon icon={faChevronLeft} />
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={onToggle}
        // Room for three lines of clue, always, so the bar never grows or shrinks
        className="flex-1 flex items-center min-w-0 h-[calc(3lh+1rem)] px-1 py-2 text-base leading-snug text-left cursor-pointer disabled:cursor-default"
      >
        {word && (
          <span
            key={clueLabel(word.clue)}
            className="crossword-clue-in flex items-center gap-3 h-full"
          >
            <b className="font-accent text-lg flex-none">
              {clueLabel(word.clue)}
            </b>
            <FittedClue text={word.clue.text} />
          </span>
        )}
      </button>
      <button
        type="button"
        aria-label="next clue"
        className={arrow}
        disabled={disabled}
        onClick={() => onStep(1)}
      >
        <FontAwesomeIcon icon={faChevronRight} />
      </button>
    </div>
  );
};

export default ClueBar;
