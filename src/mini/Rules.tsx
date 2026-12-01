// How to play a puzzle, as pages to flip through: the clock, filling in, the three
// checks. Just the playing: the rest of Late Edition is About.tsx. Opens by itself before
// your first puzzle in this browser, then from "see the rules" under the start button.
import { useEffect, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowDown,
  faArrowRight,
  faCircleCheck,
  faHandPointer,
  faPause,
  faStopwatch,
} from '@fortawesome/free-solid-svg-icons';
import { MAX_CHECKS, formatTime } from './crossword/board';
import { CheckTimeline } from './checks';
import { Page, PagesModal, hasSeen, useLoop } from './PagesModal';
import type { FC } from 'react';
import { cn } from '@/utils';

const SEEN_KEY = 'late-edition:rules-seen';

/** Whether this browser has been through the rules */
export const hasSeenRules = () => hasSeen(SEEN_KEY);

// ---- A little practice grid ----

/** CAT / ORE / WE#: three across, three down, one black square */
const DEMO = ['C', 'A', 'T', 'O', 'R', 'E', 'W', 'E', '#'];

type Direction = 'across' | 'down';

/** The squares in the word through a cell, going one way */
const wordThrough = (cell: number, direction: Direction) =>
  DEMO.map((_, i) => i).filter((i) =>
    DEMO[i] === '#'
      ? false
      : direction === 'across'
        ? Math.floor(i / 3) === Math.floor(cell / 3)
        : i % 3 === cell % 3,
  );

const DemoGrid: FC<{
  letters: Array<string>;
  cursor?: number;
  word?: Array<number>;
  checked?: Array<number>;
  wrong?: Array<number>;
  onTap?: (cell: number) => void;
}> = ({ letters, cursor, word = [], checked = [], wrong = [], onTap }) => (
  <div className="grid grid-cols-3 gap-px w-36 bg-ink border-2 border-ink rounded-sketch overflow-hidden select-none">
    {DEMO.map((answer, cell) =>
      answer === '#' ? (
        <span key={cell} className="aspect-square bg-ink" />
      ) : (
        <button
          key={cell}
          type="button"
          tabIndex={onTap ? 0 : -1}
          aria-label={`square ${cell + 1}`}
          onClick={() => onTap?.(cell)}
          className={cn(
            'relative grid place-items-center aspect-square bg-white font-accent font-bold text-2xl',
            onTap ? 'cursor-pointer' : 'cursor-default',
            word.includes(cell) && 'bg-sky',
            cell === cursor && 'bg-butter',
          )}
        >
          <span
            key={letters[cell]}
            className={cn(
              'news-letter-in',
              checked.includes(cell) && 'text-[#2f5fb3]',
            )}
          >
            {letters[cell]}
          </span>
          {wrong.includes(cell) && (
            <svg
              aria-label="wrong"
              viewBox="0 0 10 10"
              className="absolute inset-0 size-full animate-pop"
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
        </button>
      ),
    )}
  </div>
);

// ---- The pages ----

/** A clock that only goes up, ticking while the page is showing */
const ClockPage = () => {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <Page
      title="the clock never stops"
      art={
        <div className="flex items-center gap-5">
          <span className="flex items-center gap-2 px-4 py-2 bg-white border-2 border-ink rounded-sketch font-accent font-bold text-4xl tabular-nums">
            <FontAwesomeIcon icon={faStopwatch} className="text-2xl" />
            {formatTime(seconds)}
          </span>
          {/* The pause button you won't find */}
          <span
            aria-label="no pause button"
            className="rules-nope relative grid place-items-center size-12 bg-white border-2 border-line rounded-full text-pencil"
          >
            <FontAwesomeIcon icon={faPause} />
            <span className="absolute w-14 h-0.5 bg-coral rotate-45 rounded-full" />
          </span>
        </div>
      }
    >
      No pausing. It runs from <b>start</b> until you finish, even if you leave.
    </Page>
  );
};

/** The order the demo types its squares in: CAT, ORE, WE */
const TYPING = [0, 1, 2, 3, 4, 5, 6, 7];

/** A blank, then each letter typing in, then a long look at the full grid */
const FILL_STEPS = [700, ...TYPING.map(() => 330), 2200];

/** The grid filling itself in, the cursor stepping along each word */
const FillPage = () => {
  const step = useLoop(FILL_STEPS);
  // Step 0 is blank; step k has typed k letters; the last holds the full grid
  const typed = Math.min(step, TYPING.length);
  const cursor = typed < TYPING.length ? TYPING[typed] : undefined;
  return (
    <Page
      title="fill it in"
      art={
        <div className="flex flex-col items-center gap-2">
          <DemoGrid
            letters={DEMO.map((letter, i) =>
              TYPING.indexOf(i) < typed && letter !== '#' ? letter : '',
            )}
            cursor={cursor}
            word={cursor === undefined ? [] : wordThrough(cursor, 'across')}
          />
          <span className="flex items-center gap-1.5 px-3 py-0.5 bg-sky border-2 border-ink rounded-sketch-alt font-accent font-bold">
            <FontAwesomeIcon icon={faArrowRight} />
            across
            <span className="text-pencil">·</span>
            <FontAwesomeIcon icon={faArrowDown} />
            down
          </span>
        </div>
      }
    >
      Tap a square to type there. Tap it again to switch across and down.
    </Page>
  );
};

/** OPE and WA where ORE and WE go: two wrong letters for the check to find */
const GUESSES = DEMO.map((letter, i) =>
  letter === '#' ? '' : i === 4 ? 'P' : i === 7 ? 'A' : letter,
);
const FILLED = GUESSES.map((_, i) => i).filter((i) => GUESSES[i]);

/** Waiting, then the tap and its marks, held a while */
const CHECK_STEPS = [1400, 2800];

/** Check tapped: wrong letters crossed out, right ones locked in blue */
const ChecksPage = () => {
  const step = useLoop(CHECK_STEPS);
  const checked = step === 1;
  return (
    <Page
      title="three checks, that's all"
      art={
        <div className="flex flex-col items-center gap-3 w-full">
          <div className="flex items-center gap-4">
            <DemoGrid
              letters={GUESSES}
              wrong={
                checked ? FILLED.filter((i) => GUESSES[i] !== DEMO[i]) : []
              }
              checked={
                checked ? FILLED.filter((i) => GUESSES[i] === DEMO[i]) : []
              }
            />
            <span className="relative">
              <span
                key={step}
                aria-hidden
                className={cn(
                  'flex flex-col items-center gap-1.5 px-3 py-2 bg-white border-2 border-ink rounded-sketch-alt font-accent font-bold text-lg leading-none',
                  step === 0 ? 'shadow-pencil-sm' : 'animate-pop',
                )}
              >
                <span className="flex items-center gap-1.5">
                  <FontAwesomeIcon icon={faCircleCheck} />
                  check
                </span>
                <span className="flex gap-0.5">
                  {Array.from({ length: MAX_CHECKS }, (_, i) => (
                    <span
                      key={i}
                      className={cn(
                        'size-2.5 border-2 border-current rounded-full',
                        i < MAX_CHECKS - (checked ? 1 : 0) && 'bg-current',
                      )}
                    />
                  ))}
                </span>
              </span>
              {/* A finger tapping it */}
              {checked && (
                <FontAwesomeIcon
                  key={`tap-${step}`}
                  icon={faHandPointer}
                  className="absolute -right-2 -bottom-4 text-2xl text-ink animate-pop"
                />
              )}
            </span>
          </div>
          <CheckTimeline
            seconds={60}
            checks={checked ? [24] : []}
            className="w-full"
          />
        </div>
      }
    >
      Three per puzzle. Wrong letters get crossed out, right ones lock. Each
      shows on your timeline.
    </Page>
  );
};

/** The rules for playing, a page at a time */
export const RulesModal: FC<{ onClose: () => void }> = ({ onClose }) => (
  <PagesModal
    pages={[ClockPage, FillPage, ChecksPage]}
    heading="how to play"
    seenKey={SEEN_KEY}
    onClose={onClose}
  />
);
