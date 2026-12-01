// Pages to flip through in a modal, for Late Edition's two guides: how to play a puzzle
// (Rules.tsx) and how the rest of it works (About.tsx). Each opens by itself the first
// time in a browser, then only when asked for.
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowLeft,
  faArrowRight,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import type { FC, ReactNode } from 'react';
import Button from '@/components/Button';
import { cn } from '@/utils';

/** Whether this browser has been through a guide (storage can throw: then assume not) */
export const hasSeen = (seenKey: string) => {
  try {
    return localStorage.getItem(seenKey) === '1';
  } catch {
    return false;
  }
};

export const markSeen = (seenKey: string) => {
  try {
    localStorage.setItem(seenKey, '1');
  } catch {
    // Private mode: they'll just see it again next time
  }
};

/**
 * Steps through an animation's steps forever: each holds for its own duration (give the
 * last a long one, as the pause before it starts over). With reduced motion it rests on
 * the last step.
 */
export const useLoop = (durations: Array<number>) => {
  const [step, setStep] = useState(0);
  // Not every browser (or test DOM) has matchMedia
  const still =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => {
    if (still) return;
    const timer = setTimeout(
      () => setStep((s) => (s + 1) % durations.length),
      durations[step],
    );
    return () => clearTimeout(timer);
  }, [step, durations, still]);
  return still ? durations.length - 1 : step;
};

/** One page: a title, something to look at, and a line or two */
export const Page: FC<{
  title: string;
  art: ReactNode;
  children: ReactNode;
}> = ({ title, art, children }) => (
  <div className="flex flex-col items-center gap-4 text-center">
    <h3 className="font-accent font-bold text-3xl leading-none">{title}</h3>
    <div className="grid place-items-center w-full min-h-44">{art}</div>
    <p className="text-sm text-pencil text-balance leading-snug">{children}</p>
  </div>
);

/**
 * A few pages to flip through: arrows, dots, swiping or the arrow keys, each page sliding
 * in from the side you're heading. Closing (or "got it") counts as having seen them.
 */
export const PagesModal: FC<{
  pages: Array<FC>;
  /** Small print over the pages, like "how to play" */
  heading: string;
  /** Remembers this browser has seen them (see hasSeen) */
  seenKey: string;
  onClose: () => void;
}> = ({ pages: PAGES, heading: label, seenKey, onClose }) => {
  const [page, setPage] = useState(0);
  const [heading, setHeading] = useState<'right' | 'left'>('right');
  const titleId = useId();
  const swipeFrom = useRef<number | null>(null);
  const last = page === PAGES.length - 1;

  const go = (to: number) => {
    if (to < 0 || to >= PAGES.length || to === page) return;
    setHeading(to > page ? 'right' : 'left');
    setPage(to);
  };
  const close = () => {
    markSeen(seenKey);
    onClose();
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
      if (event.key === 'ArrowRight') go(page + 1);
      if (event.key === 'ArrowLeft') go(page - 1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const Current = PAGES[page];

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 animate-in fade-in"
      onClick={close}
    >
      <div
        role="dialog"
        aria-modal
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => (swipeFrom.current = event.clientX)}
        onPointerUp={(event) => {
          if (swipeFrom.current === null) return;
          const dx = event.clientX - swipeFrom.current;
          swipeFrom.current = null;
          if (Math.abs(dx) > 50) go(page + (dx < 0 ? 1 : -1));
        }}
        className="relative flex flex-col gap-4 w-full max-w-sm max-h-full overflow-y-auto p-5 bg-paper border-2 border-ink rounded-sketch shadow-pencil animate-pop"
      >
        <div className="flex items-center justify-between">
          <h2
            id={titleId}
            className="text-xs tracking-[0.2em] text-pencil uppercase"
          >
            {label} · {page + 1} of {PAGES.length}
          </h2>
          <button
            type="button"
            aria-label={`close ${label}`}
            onClick={close}
            className="grid place-items-center size-8 text-lg cursor-pointer"
          >
            <FontAwesomeIcon icon={faXmark} />
          </button>
        </div>

        <div
          key={page}
          className={
            heading === 'right' ? 'rules-from-right' : 'rules-from-left'
          }
        >
          <Current />
        </div>

        <div className="flex items-center justify-between gap-3">
          <Button
            variant="base"
            size="sm"
            disableLoad
            aria-label="previous page"
            disabled={page === 0}
            onClick={() => go(page - 1)}
          >
            <FontAwesomeIcon icon={faArrowLeft} />
          </Button>
          <div className="flex gap-1.5">
            {PAGES.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`page ${i + 1}`}
                aria-current={i === page}
                onClick={() => go(i)}
                className={cn(
                  'h-2.5 border-2 border-ink rounded-full cursor-pointer transition-all',
                  i === page ? 'w-6 bg-ink' : 'w-2.5 bg-white',
                )}
              />
            ))}
          </div>
          {last ? (
            <Button size="sm" disableLoad onClick={close}>
              got it
            </Button>
          ) : (
            <Button
              size="sm"
              disableLoad
              aria-label="next page"
              onClick={() => go(page + 1)}
            >
              <FontAwesomeIcon icon={faArrowRight} />
            </Button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};
