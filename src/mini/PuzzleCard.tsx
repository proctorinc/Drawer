import { Link } from '@tanstack/react-router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faClock, faStar, faTrophy } from '@fortawesome/free-solid-svg-icons';
import { format, parseISO } from 'date-fns';
import { formatSolveTime } from './api';
import { SPECIAL_NAME } from './brand';
import { ChecksUsed } from './checks';
import { GridGlyph, PlaySquare, Stamp, shapeOf } from './ui';
import type { FC } from 'react';
import type { MiniPuzzle } from './types';
import { CountDownTimer } from '@/daily/CountdownTimer';
import { cn } from '@/utils';

/** A puzzle's headline: the AI's title, or failing that its day */
export const headline = (puzzle: { day: string; title: string }) =>
  puzzle.title ||
  `${format(parseISO(puzzle.day), 'EEEE').toLowerCase()}'s puzzle`;

/**
 * Today's puzzle, the page's centerpiece: the date across its top, the grid's shape on a slip of yellow, its headline, and the one button
 * that plays it (once you have: your stamped time, and buttons to your grid and the
 * standings). Only those buttons press; the card itself is just the board it hangs on.
 */
const PuzzleCard: FC<{ puzzle: MiniPuzzle }> = ({ puzzle }) => {
  const weekend = puzzle.special;
  const solve = puzzle.solve;

  return (
    <section
      aria-label="today's mini"
      // The whole card opens it (the headline's link covers it), but it doesn't press or
      // tilt like a button: a pointer, and the headline underlined on hover, is all
      // The weekly special is black all over, gold where today's is coloured
      className={cn(
        'group relative w-full border-2 border-ink rounded-sketch shadow-pencil cursor-pointer',
        weekend ? 'bg-ink text-paper' : 'bg-white',
      )}
    >
      {/* The date across the top, like a page's header */}
      <header
        className={cn(
          'flex items-center justify-between gap-3 px-4 pt-4 pb-3 border-b-2 border-ink rounded-t-[inherit]',
          weekend ? 'border-gold/40 text-gold' : 'bg-sky',
        )}
      >
        <span className="flex flex-col items-start gap-1.5">
          <span className="font-accent font-bold text-2xl leading-none">
            {format(parseISO(puzzle.day), 'EEEE, MMMM do').toLowerCase()}
          </span>
          {weekend && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-gold text-ink border-2 border-ink rounded-full font-accent font-bold text-base leading-tight -rotate-2">
              <FontAwesomeIcon icon={faStar} />
              {SPECIAL_NAME}
            </span>
          )}
        </span>
        {puzzle.emoji && (
          <span aria-hidden className="text-3xl leading-none">
            {puzzle.emoji}
          </span>
        )}
      </header>

      <div className="flex items-center gap-5 px-4 py-5">
        {/* The grid's shape on a slip of yellow (dark, edged in gold, on the special) */}
        <span className="relative flex-none">
          <span
            aria-hidden
            className={cn(
              'absolute -inset-2.5 rotate-3 border-2 border-ink rounded-sketch-alt',
              // On the black card, a dark slip edged in gold, so the gold grid shows
              weekend ? 'bg-paper/10 border-gold' : 'bg-butter',
            )}
          />
          <GridGlyph
            shape={shapeOf(puzzle.grid)}
            solved={solve !== null}
            weekend={weekend}
            className={cn('relative -rotate-2', weekend ? 'w-32' : 'w-28')}
          />
        </span>

        <div className="flex flex-col items-start gap-2.5 min-w-0">
          <h1 className="font-accent font-bold text-[2rem] leading-[1.05] text-balance">
            <Link
              to={solve ? '/mini/$day/standings' : '/mini/$day'}
              params={{ day: puzzle.day }}
              aria-label={solve ? 'see the standings' : 'play'}
              className="decoration-2 underline-offset-4 group-hover:underline after:absolute after:inset-0 after:z-0"
            >
              {/* The date's up top, so an untitled one is just today's mini */}
              {puzzle.title || "today's mini"}
            </Link>
          </h1>
          {puzzle.theme && (
            <p
              className={cn(
                '-mt-1 text-sm italic',
                weekend ? 'text-paper/70' : 'text-pencil',
              )}
            >
              {puzzle.theme}
            </p>
          )}
          {solve ? (
            <span className="flex flex-wrap items-center gap-2.5">
              <Stamp className={weekend ? 'border-gold text-gold' : undefined}>
                {formatSolveTime(solve.seconds)}
                <ChecksUsed
                  checks={solve.checks}
                  assisted={solve.assisted}
                  className="text-current"
                />
              </Stamp>
              <Link
                to="/mini/$day"
                params={{ day: puzzle.day }}
                aria-label="view your grid"
                className="relative z-10"
              >
                <PlaySquare
                  size="sm"
                  kind="view"
                  tone={weekend ? 'gold' : 'ink'}
                />
              </Link>
              <Link
                to="/mini/$day/standings"
                params={{ day: puzzle.day }}
                aria-label="see the standings"
                className="press relative z-10 grid place-items-center size-10 bg-white border-2 border-ink rounded-sketch shadow-pencil-sm hover:-rotate-2"
              >
                <FontAwesomeIcon icon={faTrophy} />
              </Link>
            </span>
          ) : (
            // The card's link already plays it: this is what it looks like
            <PlaySquare tone={weekend ? 'gold' : 'ink'} />
          )}
        </div>
      </div>

      {/* When the next one lands: on the Daily Doodle's clock */}
      <footer
        className={cn(
          'flex items-center justify-center gap-2 px-4 py-2 border-t-2 border-dashed text-sm',
          weekend ? 'border-gold/40 text-paper/70' : 'border-line text-pencil',
        )}
      >
        <FontAwesomeIcon icon={faClock} />
        next mini in
        <CountDownTimer
          monospace
          className={cn(
            'font-accent font-bold text-lg',
            weekend ? 'text-gold' : 'text-ink',
          )}
        />
      </footer>
    </section>
  );
};

export default PuzzleCard;
