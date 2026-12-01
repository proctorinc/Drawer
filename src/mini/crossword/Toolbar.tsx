import { useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCaretDown, faCircleCheck } from '@fortawesome/free-solid-svg-icons';
import { MAX_CHECKS, formatTime } from './board';
import type { FC } from 'react';
import type { Action, ClearScope } from './board';
import { ConfirmDialog } from '@/components/Confirm';
import { cn } from '@/utils';

type MenuItem = { label: string; action: Action };

/** A word that opens a short list of choices below it */
const Menu: FC<{
  label: string;
  items: Array<MenuItem>;
  disabled: boolean;
  onPick: (action: Action) => void;
}> = ({ label, items, disabled, onPick }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(!open)}
        className={cn(
          'flex items-center gap-1 px-2 py-1 font-accent font-bold text-lg border-2 border-transparent rounded-sketch-alt cursor-pointer disabled:cursor-default disabled:text-pencil',
          open && 'bg-butter border-ink',
        )}
      >
        {label}
        <FontAwesomeIcon icon={faCaretDown} className="text-sm" />
      </button>
      {open && (
        <ul className="absolute right-0 top-full z-20 mt-1 min-w-40 py-1 bg-white border-2 border-ink rounded-sketch shadow-pencil-sm animate-pop">
          {items.map((item) => (
            <li key={item.label}>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onPick(item.action);
                }}
                className="flex items-center justify-between gap-3 w-full px-3 py-1.5 text-left text-lg hover:bg-sky cursor-pointer"
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const clears: Array<[ClearScope, string]> = [
  ['incomplete', 'incomplete'],
  ['word', 'word'],
  ['puzzle', 'puzzle'],
];

/**
 * Checks the whole grid, at most MAX_CHECKS times. The dots beside it are the checks
 * left. Each one counts against your solve, so tapping it asks first, in a dialog.
 */
const CheckButton: FC<{
  left: number;
  enabled: boolean;
  onCheck: () => void;
}> = ({ left, enabled, onCheck }) => {
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    if (!enabled) setAsking(false);
  }, [enabled]);

  return (
    <>
      <button
        type="button"
        disabled={!enabled}
        aria-label={`check puzzle, ${left} of ${MAX_CHECKS} left`}
        onClick={() => setAsking(true)}
        className={cn(
          'press flex items-center gap-2 px-3 py-1 bg-white border-2 border-ink rounded-sketch-alt shadow-pencil-sm font-accent font-bold text-lg leading-none cursor-pointer hover:-rotate-1',
          'disabled:cursor-default disabled:rotate-0 disabled:text-pencil disabled:border-dashed disabled:border-line disabled:shadow-none',
        )}
      >
        <FontAwesomeIcon icon={faCircleCheck} />
        <span>check</span>
        <span aria-hidden className="flex gap-0.5">
          {Array.from({ length: MAX_CHECKS }, (_, i) => (
            <span
              key={i}
              className={cn(
                'size-2.5 border-2 border-current rounded-full',
                i < left && 'bg-current',
              )}
            />
          ))}
        </span>
      </button>
      {asking && (
        <ConfirmDialog
          title="use a check?"
          message={`wrong letters get crossed out, right ones lock. it shows on your time, and you'll have ${left - 1} left.`}
          confirmLabel="check"
          cancelLabel="not yet"
          onConfirm={() => {
            setAsking(false);
            onCheck();
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </>
  );
};

type Props = {
  seconds: number;
  /** The clock is ticking: the menus are open to you */
  playing: boolean;
  /** Puzzle checks still yours to use */
  checksLeft: number;
  /** A check is left and there's something new to check */
  canCheck: boolean;
  onAction: (action: Action) => void;
};

/** The clock (it never stops: there's no pausing), then the puzzle check and clear */
const Toolbar: FC<Props> = ({
  seconds,
  playing,
  checksLeft,
  canCheck,
  onAction,
}) => (
  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 w-full">
    <span
      aria-label="time"
      className="font-accent font-bold text-2xl tabular-nums min-w-12"
    >
      {formatTime(seconds)}
    </span>
    <div className="flex items-center gap-1">
      <CheckButton
        left={checksLeft}
        enabled={canCheck}
        onCheck={() => onAction({ type: 'checkPuzzle' })}
      />
      <Menu
        label="clear"
        disabled={!playing}
        onPick={onAction}
        items={clears.map(([scope, label]) => ({
          label,
          action: { type: 'clear', scope } as const,
        }))}
      />
    </div>
  </div>
);

export default Toolbar;
