import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faChevronDown,
  faCrown,
  faHourglassHalf,
  faLock,
  faStar,
} from '@fortawesome/free-solid-svg-icons';
import { format, parseISO } from 'date-fns';
import { formatSolveTime, useMiniArchive } from './api';
import { SPECIAL_NAME } from './brand';
import { MiniLoading, MiniMessage } from './MiniMessage';
import { SectionHead } from './paper';
import { headline } from './PuzzleCard';
import { SolveTime, TimesList } from './Leaderboard';
import { ChecksUsed } from './checks';
import { firstFew, ranks } from './players';
import ProfilePic from './ProfilePic';
import { GridGlyph, PlaySquare } from './ui';
import type { FC } from 'react';
import type { MiniArchiveDay, MiniTime } from './types';
import type { User } from '@/api/Api';
import { CountDownTimer } from '@/daily/CountdownTimer';
import { cn } from '@/utils';

/** The days in month order, as they come (newest first) */
const byMonth = (days: Array<MiniArchiveDay>) => {
  const months = new Map<string, Array<MiniArchiveDay>>();
  for (const day of days) {
    const month = day.day.slice(0, 7);
    months.set(month, [...(months.get(month) ?? []), day]);
  }
  return [...months];
};

/**
 * Who won, up front: a crown, their face and name and time (all of them, on a tie), then
 * the rest of the faces. Tapping it lists everyone.
 */
const Players: FC<{ players: Array<MiniTime>; weekend: boolean }> = ({
  players,
  weekend,
}) => {
  const [open, setOpen] = useState(false);
  const places = ranks(players);
  const winners = players.filter((_, i) => places[i] === 1);
  const rest = players.slice(winners.length);
  const { shown, more } = firstFew(rest, 3);
  const best = winners[0];
  const names = winners.map((winner) => winner.user.username).join(' & ');

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-label={`won by ${names} in ${formatSolveTime(best.seconds)}, ${players.length} played`}
        onClick={() => setOpen(!open)}
        className={cn(
          'flex items-center gap-2 w-full px-3 py-1.5 border-t-2 border-dashed cursor-pointer text-left',
          weekend ? 'border-gold/50' : 'border-line',
        )}
      >
        <FontAwesomeIcon
          icon={faCrown}
          className={cn('text-sm', weekend ? 'text-gold' : 'text-gold-deep')}
        />
        <span className="flex -space-x-2">
          {winners.slice(0, 2).map((winner) => (
            <ProfilePic key={winner.user.id} user={winner.user} size="sm" />
          ))}
        </span>
        <span className="flex flex-col min-w-0 leading-tight">
          <b className="font-accent text-lg truncate">{names}</b>
          <span className="flex items-center gap-1.5 text-sm tabular-nums">
            {formatSolveTime(best.seconds)}
            <ChecksUsed checks={best.checks} assisted={best.assisted} />
          </span>
        </span>
        <span className="flex flex-1 items-center justify-end gap-1">
          <span className="flex -space-x-2">
            {shown.map((player) => (
              <ProfilePic key={player.user.id} user={player.user} size="xs" />
            ))}
          </span>
          {more > 0 && <span className="text-sm">+{more}</span>}
        </span>
        <FontAwesomeIcon
          icon={faChevronDown}
          className={cn('text-xs transition-transform', open && 'rotate-180')}
        />
      </button>
      {open && (
        <div className="px-2 py-2 bg-white text-ink rounded-b-[inherit]">
          <TimesList times={players} />
        </div>
      )}
    </>
  );
};

/**
 * Before you've done a day: whose faces are on it, by name, and a lock where the best
 * time would be. No times or order until you've finished it yourself.
 */
const FinishedLocked: FC<{ users: Array<User>; weekend: boolean }> = ({
  users,
  weekend,
}) => {
  const { shown, more } = firstFew(users, 3);
  return (
    <div
      aria-label={`${users.length} done; finish it to see their times`}
      className={cn(
        'flex items-center gap-2 w-full px-3 py-1.5 border-t-2 border-dashed',
        weekend ? 'border-gold/50' : 'border-line',
      )}
    >
      <span className="flex -space-x-2">
        {shown.map((user) => (
          <ProfilePic key={user.id} user={user} size="xs" />
        ))}
      </span>
      {more > 0 && <span className="text-sm">+{more}</span>}
      <span
        className={cn(
          'flex flex-1 items-center justify-end gap-1.5 text-sm',
          weekend ? 'text-paper/70' : 'text-pencil',
        )}
      >
        <FontAwesomeIcon icon={faLock} className="text-xs" />
        times after you finish
      </span>
    </div>
  );
};

/** One day's mini: its grid, its date and headline, and a play square or your time */
export const DayRow: FC<{ day: MiniArchiveDay; isToday: boolean }> = ({
  day,
  isToday,
}) => {
  const weekend = day.special;
  const date = parseISO(day.day);
  // Still to play opens the grid; done, or over, opens the standings
  const toGrid = !day.solve && day.playable;
  const lastChance = toGrid && !isToday;
  return (
    <div
      className={cn(
        'w-full border-2 border-ink rounded-sketch',
        weekend ? 'bg-ink text-paper' : 'bg-white',
      )}
    >
      <div
        className={cn(
          'flex items-center gap-3 w-full px-3',
          weekend ? 'py-3' : 'py-2',
        )}
      >
        <Link
          to={toGrid ? '/mini/$day' : '/mini/$day/standings'}
          params={{ day: day.day }}
          aria-label={toGrid ? undefined : `standings for ${headline(day)}`}
          className="flex flex-1 items-center gap-3 min-w-0"
        >
          <GridGlyph
            shape={day.shape}
            solved={day.solve !== null}
            weekend={weekend}
            className={weekend ? 'w-16' : 'w-11'}
          />
          {/* The date as a paper sets it: a big numeral over the day */}
          <span className="flex flex-col items-center w-9 flex-none leading-none">
            <b className="font-accent font-bold text-[1.7rem]">
              {format(date, 'd')}
            </b>
            <span
              className={cn('text-xs', weekend ? 'text-gold' : 'text-pencil')}
            >
              {format(date, 'EEE').toLowerCase()}
            </span>
          </span>
          <span className="flex flex-col flex-1 min-w-0 gap-0.5">
            {lastChance && (
              // One line, however narrow: on the narrowest phones the words go and the
              // hourglass and the time left stay
              <span className="flex items-center gap-1 font-accent font-bold text-sm leading-none text-coral whitespace-nowrap">
                <FontAwesomeIcon icon={faHourglassHalf} className="text-xs" />
                <span className="max-[359px]:hidden">last chance ·</span>
                <CountDownTimer format="short" /> left
              </span>
            )}
            {(weekend || isToday) && (
              <span
                className={cn(
                  'flex items-center gap-1 font-accent font-bold text-base leading-none',
                  weekend ? 'text-gold' : 'text-coral',
                )}
              >
                {weekend && <FontAwesomeIcon icon={faStar} />}
                {weekend ? SPECIAL_NAME : 'today'}
              </span>
            )}
            <span
              className={cn(
                'font-accent font-bold leading-tight truncate',
                weekend ? 'text-xl' : 'text-lg',
              )}
            >
              {day.emoji && <span aria-hidden>{day.emoji} </span>}
              {headline(day)}
            </span>
            {/* Your time under the headline, so the title keeps its room by the view button */}
            {day.solve && (
              <SolveTime
                seconds={day.solve.seconds}
                checks={day.solve.checks}
                assisted={day.solve.assisted}
                className={cn(
                  'text-base',
                  weekend && '[&_.text-pencil]:text-gold',
                )}
              />
            )}
            {day.theme && (
              <span
                className={cn(
                  'text-xs italic truncate',
                  weekend ? 'text-paper/70' : 'text-pencil',
                )}
              >
                {day.theme}
              </span>
            )}
          </span>
          {toGrid && (
            <span aria-label="play">
              <PlaySquare
                size="sm"
                tone={weekend ? 'gold' : 'ink'}
                className={weekend ? 'shadow-none' : undefined}
              />
            </span>
          )}
          {/* Over, and never played: no way to play it now */}
          {!day.solve && !day.playable && (
            <span
              className={cn(
                'flex items-center gap-1 px-2 py-0.5 border-2 border-dashed rounded-full text-sm',
                weekend
                  ? 'border-paper/40 text-paper/70'
                  : 'border-line text-pencil',
              )}
            >
              <FontAwesomeIcon icon={faLock} className="text-xs" />
              over
            </span>
          )}
        </Link>
        {/* The only way back to a finished grid */}
        {day.solve && (
          <Link
            to="/mini/$day"
            params={{ day: day.day }}
            aria-label="view your grid"
          >
            <PlaySquare
              size="sm"
              kind="view"
              tone={weekend ? 'gold' : 'ink'}
              className={weekend ? 'shadow-none' : undefined}
            />
          </Link>
        )}
      </div>
      {day.players.length > 0 && (
        <Players players={day.players} weekend={weekend} />
      )}
      {day.finished.length > 0 && (
        <FinishedLocked users={day.finished} weekend={weekend} />
      )}
    </div>
  );
};

/** Every mini so far, by month, with your times */
const MiniArchivePage = () => {
  const archive = useMiniArchive();

  return (
    // The frame holds still, so the list scrolls inside it
    <div className="flex flex-col gap-6 self-stretch -mx-4 px-4 pb-2 overflow-y-auto overscroll-contain">
      {archive.isPending ? (
        <MiniLoading />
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
                key={day.day}
                day={day}
                isToday={day.day === archive.data.today}
              />
            ))}
          </section>
        ))
      )}
    </div>
  );
};

export default MiniArchivePage;
