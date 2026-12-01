import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faCircleCheck,
  faHourglassHalf,
  faLock,
  faTrophy,
} from '@fortawesome/free-solid-svg-icons';
import { formatSolveTime, useMiniTimes } from './api';
import { ChecksUsed, TimeBar, scaleFor } from './checks';
import { ranks } from './players';
import { MiniLoading, MiniMessage } from './MiniMessage';
import { SectionHead } from './paper';
import ProfilePic from './ProfilePic';
import type { FC } from 'react';
import type { MiniTime, MiniTimes } from './types';
import type { User } from '@/api/Api';
import useUser from '@/auth/hooks/useUser';
import { cn } from '@/utils';

/** A finish's time, and how many puzzle checks it used, if any */
export const SolveTime: FC<{
  seconds: number;
  checks: Array<number>;
  assisted?: boolean;
  className?: string;
}> = ({ seconds, checks, assisted, className }) => (
  <span
    className={cn(
      'flex items-center gap-1.5 font-accent font-bold text-xl tabular-nums',
      className,
    )}
  >
    <ChecksUsed checks={checks} assisted={assisted} />
    {formatSolveTime(seconds)}
  </span>
);

/** Everyone's finishes, best first, with yours picked out in butter */
export const TimesList: FC<{ times: Array<MiniTime> }> = ({ times }) => {
  const me = useUser();
  const places = ranks(times);
  // One scale for everyone, so bars compare at a glance
  const scale = scaleFor(times.map((time) => time.seconds));

  return (
    <ol className="flex flex-col gap-1.5">
      {times.map((time, i) => (
        <li
          key={time.user.id}
          className={cn(
            'flex flex-col gap-1 px-2.5 py-1.5 border-2 rounded-sketch-alt',
            time.user.id === me.id
              ? 'bg-butter border-ink'
              : 'border-transparent',
          )}
        >
          <span className="flex items-center gap-2.5">
            <span className="w-5 font-accent font-bold text-lg text-center">
              {places[i]}
            </span>
            <ProfilePic user={time.user} size="sm" />
            <span className="flex-1 min-w-0 truncate">
              {time.user.username}
            </span>
            <SolveTime
              seconds={time.seconds}
              checks={time.checks}
              assisted={time.assisted}
            />
          </span>
          {/* Their attempt, the width of the row, on the same scale as everyone's */}
          <TimeBar seconds={time.seconds} checks={time.checks} scale={scale} />
        </li>
      ))}
    </ol>
  );
};

/** A row of faces with names under them */
const Faces: FC<{ users: Array<User> }> = ({ users }) => (
  <ul className="flex flex-wrap gap-x-3 gap-y-2">
    {users.map((user) => (
      <li key={user.id} className="flex flex-col items-center gap-1 w-14">
        <ProfilePic user={user} size="sm" />
        <span className="w-full text-xs text-center text-pencil truncate">
          {user.username}
        </span>
      </li>
    ))}
  </ul>
);

/**
 * Before you've finished: who has, by name, and nothing about how they did. The times
 * and the order are yours to see once you've solved it too (the server holds them back).
 */
const Locked: FC<{ finished: Array<User> }> = ({ finished }) => (
  <div className="flex flex-col gap-3">
    <p className="flex items-center gap-2.5 px-3 py-2 bg-white border-2 border-dashed border-line rounded-sketch-alt font-accent font-bold text-lg">
      <FontAwesomeIcon icon={faLock} className="text-pencil" />
      finish it to see the times
    </p>
    {finished.length === 0 ? (
      <p className="font-accent font-bold text-lg text-pencil">
        nobody&apos;s done yet. first in wins
      </p>
    ) : (
      <>
        <p className="flex items-center gap-1.5 text-sm text-pencil">
          <FontAwesomeIcon icon={faCircleCheck} />
          already done
        </p>
        <Faces users={finished} />
      </>
    )}
  </div>
);

/** The friends (and maybe you) who haven't finished yet */
const StillToPlay: FC<{ users: Array<User> }> = ({ users }) => (
  <section className="flex flex-col gap-2.5">
    <SectionHead className="text-pencil">
      <FontAwesomeIcon icon={faHourglassHalf} />
      <span>still to play</span>
    </SectionHead>
    <Faces users={users} />
  </section>
);

/** Who's finished a puzzle and who's still to play */
export const Leaderboard: FC<{ times: MiniTimes; live?: boolean }> = ({
  times,
  live = false,
}) => (
  <div className="flex flex-col gap-3">
    <SectionHead
      aside={
        live && (
          <span className="flex items-center gap-1.5 text-coral">
            <span className="size-2 rounded-full bg-coral animate-flash" />
            live
          </span>
        )
      }
    >
      <FontAwesomeIcon icon={faTrophy} />
      <span>standings</span>
    </SectionHead>
    {times.locked ? (
      <Locked finished={times.finished} />
    ) : times.times.length === 0 ? (
      <p className="flex items-center gap-2.5 py-3 font-accent font-bold text-lg text-pencil">
        <FontAwesomeIcon icon={faTrophy} className="text-line" />
        first in wins
      </p>
    ) : (
      <TimesList times={times.times} />
    )}
    {times.waiting.length > 0 && <StillToPlay users={times.waiting} />}
  </div>
);

/** A puzzle's leaderboard, fetched; live keeps it ticking over */
export const PuzzleLeaderboard: FC<{ day: string; live?: boolean }> = ({
  day,
  live = false,
}) => {
  const times = useMiniTimes(day, { live });

  if (times.isPending) return <MiniLoading label="loading times" />;
  if (times.isError)
    return <MiniMessage error>{times.error.message}</MiniMessage>;
  return <Leaderboard times={times.data} live={live} />;
};
