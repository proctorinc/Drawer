import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faCircleCheck,
  faHandsHelping,
} from '@fortawesome/free-solid-svg-icons';
import { formatSolveTime } from './api';
import type { FC } from 'react';
import { cn } from '@/utils';

// A solve gets three puzzle checks and nothing else. Using none is the goal, so a clean
// solve shows nothing extra: only checks used get a mark.

const plural = (count: number) => `${count} check${count === 1 ? '' : 's'}`;

/**
 * How many puzzle checks a solve used, in the news red. Nothing at all for a perfect
 * solve; the helping hands for an old solve from when help was unlimited.
 */
export const ChecksUsed: FC<{
  checks: Array<number>;
  assisted?: boolean;
  className?: string;
}> = ({ checks, assisted = false, className }) => {
  if (checks.length > 0) {
    return (
      <span
        title={`${plural(checks.length)} used`}
        className={cn(
          'inline-flex items-center gap-0.5 text-coral text-base font-accent font-bold tabular-nums',
          className,
        )}
      >
        <FontAwesomeIcon icon={faCircleCheck} className="text-xs" />
        {checks.length}
        <span className="sr-only"> {plural(checks.length)} used</span>
      </span>
    );
  }
  if (assisted) {
    return (
      <span
        title="with help"
        className={cn('inline-flex text-sm text-pencil', className)}
      >
        <FontAwesomeIcon icon={faHandsHelping} />
        <span className="sr-only">with help</span>
      </span>
    );
  }
  return null;
};

/**
 * The attempt as a line: the start on the left, the finish on the right, and a mark
 * wherever a puzzle check was used. labels puts 0:00 and the finish time under the ends.
 */
export const CheckTimeline: FC<{
  seconds: number;
  checks: Array<number>;
  labels?: boolean;
  className?: string;
}> = ({ seconds, checks, labels = false, className }) => {
  const at = (second: number) =>
    seconds > 0 ? Math.min(100, (second / seconds) * 100) : 100;
  const summary =
    checks.length === 0
      ? `no checks over ${formatSolveTime(seconds)}`
      : `checks at ${checks.map(formatSolveTime).join(', ')} of ${formatSolveTime(seconds)}`;

  return (
    <div role="img" aria-label={summary} className={cn('w-full', className)}>
      {/* Inset by half a marker so marks at the very start or end stay whole */}
      <div className="relative h-3 mx-1.5">
        <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-ink" />
        <span className="absolute left-0 top-1/2 h-3 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink" />
        <span className="absolute right-0 top-1/2 h-3 w-0.5 translate-x-1/2 -translate-y-1/2 rounded-full bg-ink" />
        {checks.map((second, i) => (
          <span
            key={i}
            title={`check ${i + 1} at ${formatSolveTime(second)}`}
            style={{ left: `${at(second)}%` }}
            className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-coral border-2 border-ink"
          />
        ))}
      </div>
      {labels && (
        <div className="flex justify-between mt-0.5 font-accent text-sm leading-none text-pencil tabular-nums">
          <span>0:00</span>
          <span>{formatSolveTime(seconds)}</span>
        </div>
      )}
    </div>
  );
};

/**
 * The time a set of solves is drawn against, so their bars compare: wide enough for most
 * of them, but not stretched by one very slow solve. It's the slowest solve within twice
 * the median time; anyone slower runs off the end with a break in their bar.
 */
export const scaleFor = (seconds: Array<number>) => {
  if (seconds.length === 0) return 1;
  const sorted = [...seconds].sort((a, b) => a - b);
  const median = sorted[Math.floor((sorted.length - 1) / 2)];
  const within = sorted.filter((s) => s <= Math.max(median * 2, median + 30));
  return Math.max(1, within[within.length - 1]);
};

/** Where an overlong bar breaks, as a share of the width, and how wide the break is */
const BREAK_AT = 0.8;
const BREAK_GAP = 0.06;

/**
 * A solve's time as a bar against a shared scale (see scaleFor), with a mark at each
 * check: bars line up, so a quicker solve is a shorter bar. A solve longer than the scale
 * fills the width with a dashed break in it, its tail squeezed into the end.
 */
export const TimeBar: FC<{
  seconds: number;
  checks: Array<number>;
  scale: number;
  className?: string;
}> = ({ seconds, checks, scale, className }) => {
  const overlong = seconds > scale;
  const breakSeconds = scale * BREAK_AT;
  // Where a second falls along the width, 0 to 1
  const at = (second: number) => {
    if (!overlong) return Math.min(1, second / scale);
    if (second <= breakSeconds) return second / scale;
    const tail = 1 - BREAK_AT - BREAK_GAP;
    return (
      BREAK_AT +
      BREAK_GAP +
      ((second - breakSeconds) / (seconds - breakSeconds)) * tail
    );
  };
  // Never too short to see, or to fit its check marks
  const length = overlong ? 1 : Math.max(0.06, at(seconds));
  const summary =
    checks.length === 0
      ? `${formatSolveTime(seconds)}, no checks`
      : `${formatSolveTime(seconds)}, checks at ${checks.map(formatSolveTime).join(', ')}`;
  const line = 'absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-ink';

  return (
    <div role="img" aria-label={summary} className={cn('w-full', className)}>
      <div className="relative h-3 mx-1.5">
        {overlong ? (
          <>
            <span
              className={line}
              style={{ left: 0, width: `${BREAK_AT * 100}%` }}
            />
            {/* The break: the time it skips isn't drawn to scale */}
            <span
              aria-hidden
              className="absolute top-1/2 h-0 -translate-y-1/2 border-t-2 border-dashed border-ink"
              style={{
                left: `${BREAK_AT * 100}%`,
                width: `${BREAK_GAP * 100}%`,
              }}
            />
            <span
              className={line}
              style={{
                left: `${(BREAK_AT + BREAK_GAP) * 100}%`,
                right: 0,
              }}
            />
          </>
        ) : (
          <span
            className={line}
            style={{ left: 0, width: `${length * 100}%` }}
          />
        )}
        <span
          className="absolute top-1/2 h-3 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink"
          style={{ left: `${length * 100}%` }}
        />
        {checks.map((second, i) => (
          <span
            key={i}
            title={`check ${i + 1} at ${formatSolveTime(second)}`}
            style={{ left: `${at(second) * 100}%` }}
            className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-coral border-2 border-ink"
          />
        ))}
      </div>
    </div>
  );
};
