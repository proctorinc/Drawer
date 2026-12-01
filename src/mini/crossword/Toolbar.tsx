import { useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faCaretDown,
  faCheck,
  faPause,
  faPlay,
} from '@fortawesome/free-solid-svg-icons';
import { formatTime } from './board';
import type { FC } from 'react';
import type { Action, ClearScope, Scope } from './board';
import { cn } from '@/utils';

type MenuItem = { label: string; action: Action; checked?: boolean };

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
                {item.checked && <FontAwesomeIcon icon={faCheck} />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const scopes: Array<Scope> = ['square', 'word', 'puzzle'];
const clears: Array<[ClearScope, string]> = [
  ['incomplete', 'incomplete'],
  ['word', 'word'],
  ['puzzle', 'puzzle'],
  ['timer', 'puzzle & timer'],
];

type Props = {
  seconds: number;
  /** The clock is ticking: pausing and the menus are open to you */
  playing: boolean;
  /** Paused or not started: the button resumes instead */
  canResume: boolean;
  autocheck: boolean;
  onPause: () => void;
  onResume: () => void;
  onAction: (action: Action) => void;
};

/** The clock and its pause button, then check, reveal and clear */
const Toolbar: FC<Props> = ({
  seconds,
  playing,
  canResume,
  autocheck,
  onPause,
  onResume,
  onAction,
}) => (
  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 w-full">
    <div className="flex items-center gap-2">
      <span
        aria-label="time"
        className="font-accent font-bold text-2xl tabular-nums min-w-12"
      >
        {formatTime(seconds)}
      </span>
      {(playing || canResume) && (
        <button
          type="button"
          aria-label={playing ? 'pause' : 'resume'}
          onClick={playing ? onPause : onResume}
          className="grid place-items-center size-9 bg-white border-2 border-ink rounded-full cursor-pointer press shadow-pencil-sm"
        >
          <FontAwesomeIcon icon={playing ? faPause : faPlay} />
        </button>
      )}
    </div>
    <div className="flex items-center">
      <Menu
        label="check"
        disabled={!playing}
        onPick={onAction}
        items={[
          ...scopes.map((scope) => ({
            label: scope,
            action: { type: 'check', scope } as const,
          })),
          {
            label: 'autocheck',
            checked: autocheck,
            action: { type: 'autocheck', on: !autocheck },
          },
        ]}
      />
      <Menu
        label="reveal"
        disabled={!playing}
        onPick={onAction}
        items={scopes.map((scope) => ({
          label: scope,
          action: { type: 'reveal', scope } as const,
        }))}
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
