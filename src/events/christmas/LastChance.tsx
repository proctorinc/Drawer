import { Link } from '@tanstack/react-router';
import { lastChanceDaysLeft, useChristmas } from '../useChristmas';
import type { FC } from 'react';
import { useGetRedos } from '@/api/Api';
import { RedoIcon } from '@/components/icons';
import { cn } from '@/utils';

/** Missed ornaments shown before the rest fold into a "+N" */
const MAX_ORNAMENTS = 5;

/** A tear-off calendar down to its last few pages, one fewer each day */
export const TearOffPad: FC<{ days: number; className?: string }> = ({
  days,
  className,
}) => (
  <span
    role="img"
    aria-label={days === 1 ? 'last day' : `${days} days left`}
    className={cn('relative block flex-none w-[76px] h-[88px]', className)}
  >
    {/* The pages still under this one */}
    {Array.from({ length: Math.min(days - 1, 3) }, (_, i) => (
      <span
        key={i}
        className="absolute inset-0 bg-white border-2 border-ink rounded-[8px]"
        style={{ translate: `${(3 - i) * 1.5}px ${(3 - i) * 2.5}px` }}
      />
    ))}
    <span className="absolute inset-0 flex flex-col items-center bg-white border-2 border-ink rounded-[8px] overflow-hidden">
      <span className="flex items-center justify-around w-full h-5 px-3 bg-xmas-red border-b-2 border-ink">
        <span className="size-1.5 rounded-full bg-ink" />
        <span className="size-1.5 rounded-full bg-ink" />
      </span>
      <b className="mt-1 font-accent font-bold text-[42px] leading-none">
        {days}
      </b>
      <span className="text-sm leading-none text-pencil">
        {days === 1 ? 'last day' : 'days left'}
      </span>
    </span>
  </span>
);

/**
 * The event's last week: how long is left, and the ornaments you're missing,
 * each a tap from being drawn. Nothing before that week, or with no gaps.
 */
const LastChanceCard: FC<{ className?: string }> = ({ className }) => {
  const christmas = useChristmas();
  const { data: redos } = useGetRedos();
  const daysLeft = christmas && lastChanceDaysLeft(christmas);
  const missed = [...(redos?.freeDays ?? [])]
    .map((day) => day.slice(0, 10))
    .sort();
  if (!daysLeft || missed.length === 0) return null;

  // One left over would take as much room as the "+1" it folds into
  const shown =
    missed.length > MAX_ORNAMENTS + 1 ? missed.slice(0, MAX_ORNAMENTS) : missed;
  const more = missed.length - shown.length;

  return (
    <section
      aria-label="Last chance to finish your tree"
      className={cn(
        'flex items-center gap-4 w-full p-3.5 bg-white border-2 border-ink rounded-sketch',
        className,
      )}
    >
      <TearOffPad days={daysLeft} className="-rotate-3" />
      <div className="flex flex-col gap-2 min-w-0">
        <h2 className="font-accent font-bold text-[26px] leading-none">
          <span className="block text-xmas-red">last chance!</span>
          {missed.length === 1 ? '1 ornament' : `${missed.length} ornaments`} to
          go
        </h2>
        <ul className="flex flex-wrap items-center gap-1.5">
          {shown.map((day) => (
            <li key={day}>
              <Link
                to="/draw/redo/$day"
                params={{ day }}
                search={{ event: christmas.slug }}
                aria-label={`Draw ${new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' })}`}
                className="grid place-items-center size-9 border-2 border-dashed border-[#d9675b] rounded-full bg-[#fdeae4] text-[#b8463a] font-accent font-bold text-lg leading-none transition-[scale] duration-300 ease-[var(--ease-spring)] hover:scale-110 active:scale-95"
              >
                {Number(day.slice(8))}
              </Link>
            </li>
          ))}
          {more > 0 && (
            <li>
              <Link
                to="/draw/event/$slug"
                params={{ slug: christmas.slug }}
                aria-label={`${more} more on your tree`}
                className="px-1 font-accent font-bold text-lg text-pencil hover:text-ink"
              >
                +{more}
              </Link>
            </li>
          )}
        </ul>
        <span className="flex items-center gap-1 text-sm leading-none text-pencil">
          <RedoIcon size={13} className="flex-none" />
          tap one to catch up
        </span>
      </div>
    </section>
  );
};

export default LastChanceCard;
