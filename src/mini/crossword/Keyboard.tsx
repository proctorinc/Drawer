import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faDeleteLeft } from '@fortawesome/free-solid-svg-icons';
import type { FC } from 'react';
import type { Action } from './board';
import { cn } from '@/utils';

const rows = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];

const key =
  'grid place-items-center h-12 bg-white border-2 border-ink rounded-sketch-alt font-accent font-bold text-xl touch-manipulation cursor-pointer active:bg-butter disabled:text-pencil disabled:border-line';

type Props = {
  disabled: boolean;
  onKey: (action: Action) => void;
  className?: string;
};

/** QWERTY on screen, so phones type into the grid without the system keyboard */
const Keyboard: FC<Props> = ({ disabled, onKey, className }) => (
  <div className={cn('flex-col gap-1.5 w-full', className)}>
    {rows.map((row, index) => (
      <div key={row} className="flex justify-center gap-1">
        {[...row].map((letter) => (
          <button
            key={letter}
            type="button"
            disabled={disabled}
            onClick={() => onKey({ type: 'letter', letter })}
            className={cn(key, 'flex-1 max-w-10')}
          >
            {letter}
          </button>
        ))}
        {index === rows.length - 1 && (
          <button
            type="button"
            aria-label="backspace"
            disabled={disabled}
            onClick={() => onKey({ type: 'backspace' })}
            className={cn(key, 'flex-[1.6] max-w-16')}
          >
            <FontAwesomeIcon icon={faDeleteLeft} />
          </button>
        )}
      </div>
    ))}
  </div>
);

export default Keyboard;
