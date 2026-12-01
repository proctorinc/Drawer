import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faChevronLeft,
  faChevronRight,
} from '@fortawesome/free-solid-svg-icons';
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
        'flex items-stretch w-full min-h-14 bg-sky border-2 border-ink rounded-sketch-alt',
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
        className="flex-1 flex items-center gap-3 min-w-0 px-1 py-2 text-left text-lg leading-snug cursor-pointer disabled:cursor-default"
      >
        {word && (
          <span
            key={clueLabel(word.clue)}
            className="crossword-clue-in flex gap-3"
          >
            <b className="font-accent flex-none">{clueLabel(word.clue)}</b>
            <span>{word.clue.text}</span>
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
