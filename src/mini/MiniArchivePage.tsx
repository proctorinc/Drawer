import { Link } from '@tanstack/react-router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBolt } from '@fortawesome/free-solid-svg-icons';
import { format, parseISO } from 'date-fns';
import { formatDay, formatSolveTime, useMiniArchive } from './api';
import { MiniMessage } from './MiniGame';
import type { FC } from 'react';
import type { MiniArchiveDay } from './types';
import { cn } from '@/utils';

/** The days in month order, as they come (newest first) */
const byMonth = (days: Array<MiniArchiveDay>) => {
  const months = new Map<string, Array<MiniArchiveDay>>();
  for (const day of days) {
    const month = day.nytDate.slice(0, 7);
    months.set(month, [...(months.get(month) ?? []), day]);
  }
  return [...months];
};

const DayRow: FC<{ day: MiniArchiveDay; isToday: boolean }> = ({
  day,
  isToday,
}) => (
  <Link
    to="/mini/$nytDate"
    params={{ nytDate: day.nytDate }}
    className={cn(
      'flex items-center gap-3 w-full px-3 py-2 border-2 border-ink rounded-sketch-alt transition-transform hover:-rotate-1',
      day.solve ? 'bg-butter' : 'bg-white',
    )}
  >
    <span className="flex-1 min-w-0 leading-tight">
      <b className="font-accent text-xl">{formatDay(day.nytDate)}</b>
      <span className="block text-sm text-pencil">
        {day.width}×{day.height}
        {isToday && ' · today’s mini'}
      </span>
    </span>
    {day.solve ? (
      <span className="flex items-center gap-1.5 font-accent font-bold text-xl">
        {day.solve.assisted ? (
          <span className="font-sans font-normal text-sm text-pencil">
            with help
          </span>
        ) : (
          <FontAwesomeIcon icon={faBolt} />
        )}
        {formatSolveTime(day.solve.seconds)}
      </span>
    ) : (
      <span className="font-accent font-bold text-xl">play</span>
    )}
  </Link>
);

/** Every mini so far, by the month it ran in the NYT, with your times */
const MiniArchivePage = () => {
  const archive = useMiniArchive();

  return (
    // The frame holds still, so the list scrolls inside it
    <div className="flex flex-col gap-6 self-stretch -mx-4 px-4 pb-2 overflow-y-auto overscroll-contain">
      {archive.isPending ? (
        <MiniMessage>loading…</MiniMessage>
      ) : archive.isError ? (
        <MiniMessage error>{archive.error.message}</MiniMessage>
      ) : archive.data.days.length === 0 ? (
        <MiniMessage>no minis yet. check back soon.</MiniMessage>
      ) : (
        byMonth(archive.data.days).map(([month, days]) => (
          <section key={month} className="flex flex-col gap-2 w-full">
            <h2 className="font-accent font-bold text-2xl">
              {format(parseISO(month), 'MMMM yyyy').toLowerCase()}
            </h2>
            {days.map((day) => (
              <DayRow
                key={day.nytDate}
                day={day}
                isToday={day.nytDate === archive.data.today}
              />
            ))}
          </section>
        ))
      )}
    </div>
  );
};

export default MiniArchivePage;
