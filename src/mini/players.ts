import type { MiniTime } from './types';

/**
 * Places for times already in best-first order. A tie (same time, same checks used)
 * shares a place, and the next one skips past it: 1, 2, 2, 4.
 */
export const ranks = (times: Array<MiniTime>) =>
  times.map((time) => {
    const tiedWith = times.findIndex(
      (other) =>
        other.seconds === time.seconds &&
        other.checks.length === time.checks.length &&
        other.assisted === time.assisted,
    );
    return tiedWith + 1;
  });

/** The first few of a list, and how many more there are, for "+N" */
export const firstFew = <T>(list: Array<T>, count: number) => ({
  shown: list.slice(0, count),
  more: Math.max(0, list.length - count),
});
