// Late Edition's newspaper bits: section heads, the dateline, the edition number.
import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import type { FC, ReactNode } from 'react';
import { cn } from '@/utils';

/** The first day Late Edition ran, so today's paper is No. 1 */
const FIRST_EDITION = '2026-11-30';

/** Which number paper a play day is: No. 1 on the day Late Edition launched */
export const editionNumber = (playDay: string) =>
  differenceInCalendarDays(parseISO(playDay), parseISO(FIRST_EDITION)) + 1;

/** A newspaper section head: the name, then a rule out to the edge */
export const SectionHead: FC<{
  children: ReactNode;
  /** Sits after the rule, like a "live" dot */
  aside?: ReactNode;
  className?: string;
}> = ({ children, aside, className }) => (
  <h2
    className={cn(
      'flex items-center gap-2.5 font-accent font-bold text-xl leading-none',
      className,
    )}
  >
    {children}
    <span className="flex-1 border-t-2 border-ink" />
    {aside}
  </h2>
);

/** The thin line of small print under a paper's masthead: the date and the number */
export const Dateline: FC<{ playDay: string }> = ({ playDay }) => {
  const number = editionNumber(playDay);
  return (
    <p className="flex justify-between gap-3 pb-1.5 border-b border-ink text-xs tracking-wider text-pencil">
      <span>
        {format(parseISO(playDay), 'EEEE, MMMM d, yyyy').toLowerCase()}
      </span>
      {number > 0 && <span>no. {number}</span>}
    </p>
  );
};

/** The small tracked line over a headline */
export const Kicker: FC<{ children: ReactNode }> = ({ children }) => (
  <p className="text-xs tracking-[0.2em] text-pencil">{children}</p>
);
