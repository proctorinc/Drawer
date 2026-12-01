import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChevronDown } from '@fortawesome/free-solid-svg-icons';
import { format, parseISO } from 'date-fns';
import { formatDay, formatSolveTime, useMiniArchive } from './api';
import { MiniMessage } from './MiniMessage';
import { SectionHead } from './paper';
import { SolveTime, TimesList } from './Leaderboard';
import { firstFew } from './players';
import ProfilePic from './ProfilePic';
import type { FC } from 'react';
import type { MiniArchiveDay, MiniTime } from './types';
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

/** The best few players' faces and the best time; tapping it lists everyone */
const Players: FC<{ players: Array<MiniTime> }> = ({ players }) => {
  const [open, setOpen] = useState(false);
  const { shown, more } = firstFew(players, 3);
  const best = players[0];

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 w-full px-3 py-1.5 border-t-2 border-dashed border-ink/40 cursor-pointer text-left"
      >
        <span className="flex -space-x-2">
          {shown.map((player) => (
            <ProfilePic key={player.user.id} user={player.user} size="xs" />
          ))}
        </span>
        {more > 0 && <span className="text-sm text-pencil">+{more}</span>}
        <span className="flex-1 text-sm text-pencil text-right">
          best {formatSolveTime(best.seconds)}
        </span>
        <FontAwesomeIcon
          icon={faChevronDown}
          className={cn('text-sm transition-transform', open && 'rotate-180')}
        />
      </button>
      {open && (
        <div className="px-1 pb-2">
          <TimesList times={players} />
        </div>
      )}
    </>
  );
};

export const DayRow: FC<{ day: MiniArchiveDay; isToday: boolean }> = ({
  day,
  isToday,
}) => (
  <div
    className={cn(
      'w-full border-2 border-ink rounded-sketch-alt transition-transform hover:-rotate-1',
      day.solve ? 'bg-butter' : 'bg-white',
    )}
  >
    <Link
      to="/mini/$nytDate"
      params={{ nytDate: day.nytDate }}
      className="flex items-center gap-3 w-full px-3 py-2"
    >
      <span className="flex-1 min-w-0 leading-tight">
        <b className="font-accent text-xl">{formatDay(day.nytDate)}</b>
        <span className="block text-sm text-pencil">
          {day.width}×{day.height}
          {isToday && ' · today’s mini'}
        </span>
      </span>
      {day.solve ? (
        <SolveTime seconds={day.solve.seconds} assisted={day.solve.assisted} />
      ) : (
        <span className="font-accent font-bold text-xl">play</span>
      )}
    </Link>
    {day.players.length > 0 && <Players players={day.players} />}
  </div>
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
            <SectionHead>
              {format(parseISO(month), 'MMMM yyyy').toLowerCase()}
            </SectionHead>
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
