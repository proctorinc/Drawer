// Late Edition's own pieces: the play square, grid thumbnails, the loader, chips and the
// finish stamp. Drawn in the Daily Doodle's sketchbook hand, so it feels like the same
// friends' app; only the name, mark and background are Late Edition's own.
import './mini.css';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faEye, faPlay } from '@fortawesome/free-solid-svg-icons';
import type { IconDefinition } from '@fortawesome/free-solid-svg-icons';
import type { CSSProperties, FC, ReactNode } from 'react';
import { cn } from '@/utils';

/**
 * The bottom of a page that scrolls inside the frame: room to scroll its end out from
 * under the floating bottom bar (the frame sets --nav-room while the bar is up)
 */
export const SCROLL_END = 'pb-[calc(1rem+var(--nav-room,0px))]';

/**
 * The play button: a butter square, drawn by hand, with the play mark in it and a clue
 * number in its corner. Just the look; wrap it in the Link or button that plays.
 */
export const PlaySquare: FC<{
  size?: 'sm' | 'md' | 'lg';
  tone?: 'ink' | 'gold';
  /** view: an eye instead of the play mark, for a puzzle you've finished */
  kind?: 'play' | 'view';
  className?: string;
}> = ({ size = 'md', tone = 'ink', kind = 'play', className }) => (
  <span
    className={cn(
      'press relative grid place-items-center border-2 border-ink rounded-sketch shadow-pencil hover:-rotate-2',
      tone === 'gold' ? 'bg-gold' : 'bg-butter',
      {
        sm: 'size-10 text-sm shadow-pencil-sm',
        md: 'size-12 text-lg',
        lg: 'size-20 text-3xl',
      }[size],
      className,
    )}
  >
    {/* A clue number in the corner, as on any square that starts a word */}
    <span
      hidden={size === 'sm'}
      className={cn(
        'absolute top-0.5 left-1.5 font-accent font-bold leading-none text-ink/70',
        size === 'lg' ? 'text-sm' : 'text-xs',
      )}
    >
      1
    </span>
    {kind === 'play' ? (
      <FontAwesomeIcon icon={faPlay} className="translate-x-[8%] text-ink" />
    ) : (
      <FontAwesomeIcon icon={faEye} className="text-ink" />
    )}
  </span>
);

/**
 * A puzzle's grid in miniature: its black squares and no letters, so it's safe before
 * you've played. Solved, the white squares fill with the cursor's yellow.
 */
export const GridGlyph: FC<{
  /** A row per string, '#' for a black square */
  shape: Array<string>;
  solved?: boolean;
  /** Ink on navy for the weekly special */
  weekend?: boolean;
  className?: string;
}> = ({ shape, solved = false, weekend = false, className }) => {
  const height = shape.length;
  const width = shape[0]?.length ?? 0;
  const black = weekend ? 'var(--color-gold)' : 'var(--color-ink)';
  const white = solved
    ? 'var(--color-butter)'
    : weekend
      ? 'var(--color-ink)'
      : 'var(--color-white)';
  const line = weekend ? 'var(--color-gold)' : 'var(--color-ink)';
  return (
    <svg
      viewBox={`-0.1 -0.1 ${width + 0.2} ${height + 0.2}`}
      className={cn('flex-none', className)}
      aria-hidden
    >
      <rect width={width} height={height} fill={white} />
      {shape.flatMap((row, r) =>
        [...row].map((square, c) =>
          square === '#' ? (
            <rect
              key={`${r}-${c}`}
              x={c}
              y={r}
              width={1}
              height={1}
              fill={black}
            />
          ) : null,
        ),
      )}
      <path
        d={[
          ...Array.from(
            { length: width - 1 },
            (_, i) => `M${i + 1} 0V${height}`,
          ),
          ...Array.from(
            { length: height - 1 },
            (_, i) => `M0 ${i + 1}H${width}`,
          ),
        ].join('')}
        stroke={line}
        strokeWidth={0.06}
        strokeOpacity={weekend ? 0.5 : 1}
      />
      <rect
        width={width}
        height={height}
        fill="none"
        stroke={line}
        strokeWidth={0.14}
      />
    </svg>
  );
};

/** A puzzle's grid as a shape (its letters swapped for '.') */
export const shapeOf = (grid: Array<string>) =>
  grid.map((row) => row.replace(/[^#]/g, '.'));

/** Loading: the cursor's yellow stepping through a little grid, as if someone's solving */
export const GridLoader: FC<{ className?: string; label?: string }> = ({
  className,
  label = 'loading',
}) => {
  // The order the cursor visits the squares in: across the top, down, back
  const order = [0, 1, 2, 5, 8, 7, 6, 3, 4];
  return (
    <div
      role="status"
      aria-label={label}
      className={cn(
        'grid grid-cols-3 gap-px size-12 bg-ink border-2 border-ink rounded-sketch overflow-hidden',
        className,
      )}
    >
      {Array.from({ length: 9 }, (_, square) =>
        square === 2 || square === 6 ? (
          <span key={square} className="bg-ink" />
        ) : (
          <span
            key={square}
            className="news-loader-cell bg-white"
            style={
              {
                animationDelay: `${(order.indexOf(square) * 1.8) / 9}s`,
              } as CSSProperties
            }
          />
        ),
      )}
    </div>
  );
};

/** Small print with an icon: a grid's size, a byline, a theme */
export const Chip: FC<{
  icon: IconDefinition;
  children: ReactNode;
  className?: string;
  title?: string;
}> = ({ icon, children, className, title }) => (
  <span
    title={title}
    className={cn(
      'inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-white border-2 border-ink rounded-full text-sm whitespace-nowrap',
      className,
    )}
  >
    <FontAwesomeIcon icon={icon} className="text-[0.7rem]" />
    {children}
  </span>
);

/** Your finish, scribbled on in coral and set a touch crooked */
export const Stamp: FC<{ children: ReactNode; className?: string }> = ({
  children,
  className,
}) => (
  <span
    className={cn(
      'inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-white border-2 border-coral rounded-sketch-alt text-coral font-accent font-bold text-xl tabular-nums -rotate-3',
      className,
    )}
  >
    {children}
  </span>
);
