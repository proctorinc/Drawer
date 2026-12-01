// Late Edition's paper bits, drawn like the Daily Doodle: section heads and kickers.
import type { FC, ReactNode } from 'react';
import { cn } from '@/utils';

/** A section head: the name, then a rule out to the edge */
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
    <span className="flex-1 border-t-2 border-current" />
    {aside}
  </h2>
);

/** The small tracked line over a headline */
export const Kicker: FC<{ children: ReactNode; className?: string }> = ({
  children,
  className,
}) => (
  <p className={cn('text-xs tracking-[0.2em] text-pencil', className)}>
    {children}
  </p>
);
