import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faDeleteLeft } from '@fortawesome/free-solid-svg-icons';
import type { FC } from 'react';
import type { Action } from './board';
import { cn } from '@/utils';

/**
 * The rows and the half-key column each starts in, on a grid of 20 half-keys: staggered
 * like a real keyboard, so A sits half a key in from Q and Z right under S. Backspace takes
 * the key and a half left at the end of the bottom row.
 */
const rows: Array<[string, number]> = [
  ['QWERTYUIOP', 1],
  ['ASDFGHJKL', 2],
  ['ZXCVBNM', 4],
];
const HALF_KEYS = 20;

const key =
  'grid place-items-center h-12 bg-white border-2 border-ink rounded-sketch-alt font-accent font-bold text-xl touch-manipulation cursor-pointer active:bg-butter disabled:text-pencil disabled:border-line';

type Props = {
  disabled: boolean;
  onKey: (action: Action) => void;
  className?: string;
};

/** QWERTY on screen, so phones type into the grid without the system keyboard */
const Keyboard: FC<Props> = ({ disabled, onKey, className }) => (
  <div
    className={cn(
      'grid gap-x-1 gap-y-1.5 w-full max-w-[27rem] mx-auto',
      className,
    )}
    style={{ gridTemplateColumns: `repeat(${HALF_KEYS}, minmax(0, 1fr))` }}
  >
    {rows.flatMap(([letters, start], row) => [
      ...[...letters].map((letter, i) => (
        <button
          key={letter}
          type="button"
          disabled={disabled}
          onClick={() => onKey({ type: 'letter', letter })}
          className={key}
          style={{ gridRow: row + 1, gridColumn: `${start + i * 2} / span 2` }}
        >
          {letter}
        </button>
      )),
      ...(row === rows.length - 1
        ? [
            <button
              key="backspace"
              type="button"
              aria-label="backspace"
              disabled={disabled}
              onClick={() => onKey({ type: 'backspace' })}
              className={key}
              style={{
                gridRow: row + 1,
                gridColumn: `${start + letters.length * 2} / ${HALF_KEYS + 1}`,
              }}
            >
              <FontAwesomeIcon icon={faDeleteLeft} />
            </button>,
          ]
        : []),
    ])}
  </div>
);

export default Keyboard;
