import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBolt } from '@fortawesome/free-solid-svg-icons';
import { formatSolveTime, useMiniTimes } from './api';
import { ranks } from './players';
import { MiniMessage } from './MiniMessage';
import { SectionHead } from './paper';
import ProfilePic from './ProfilePic';
import type { FC } from 'react';
import type { MiniTime, MiniTimes } from './types';
import type { User } from '@/api/Api';
import useUser from '@/auth/hooks/useUser';
import { cn } from '@/utils';

/** A finish's time, with the bolt for no help or a tag for some */
export const SolveTime: FC<{ seconds: number; assisted: boolean }> = ({
  seconds,
  assisted,
}) => (
  <span className="flex items-center gap-1.5 font-accent font-bold text-xl">
    {assisted ? (
      <span className="font-sans font-normal text-sm text-pencil">
        with help
      </span>
    ) : (
      <FontAwesomeIcon icon={faBolt} />
    )}
    {formatSolveTime(seconds)}
  </span>
);

/** Everyone's finishes, best first, with yours picked out */
export const TimesList: FC<{ times: Array<MiniTime> }> = ({ times }) => {
  const me = useUser();
  const places = ranks(times);

  return (
    <ol className="flex flex-col gap-1.5">
      {times.map((time, i) => (
        <li
          key={time.user.id}
          className={cn(
            'flex items-center gap-2.5 px-2.5 py-1 border-2 rounded-sketch-alt',
            time.user.id === me.id
              ? 'bg-butter border-ink'
              : 'border-transparent',
          )}
        >
          <span className="w-5 font-accent font-bold text-lg text-center">
            {places[i]}
          </span>
          <ProfilePic user={time.user} size="sm" />
          <span className="flex-1 min-w-0 truncate">{time.user.username}</span>
          <SolveTime seconds={time.seconds} assisted={time.assisted} />
        </li>
      ))}
    </ol>
  );
};

/** The friends (and maybe you) who haven't finished yet */
const StillToPlay: FC<{ users: Array<User> }> = ({ users }) => (
  <section className="flex flex-col gap-3">
    <SectionHead className="text-lg">still to play</SectionHead>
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
          <span className="flex items-center gap-1 font-sans font-normal text-sm text-pencil">
            <span className="size-2 rounded-full bg-coral animate-flash" />
            live
          </span>
        )
      }
    >
      the standings
    </SectionHead>
    {times.times.length === 0 ? (
      <p className="text-pencil">
        nobody&apos;s finished it yet. first in wins.
      </p>
    ) : (
      <TimesList times={times.times} />
    )}
    {times.waiting.length > 0 && <StillToPlay users={times.waiting} />}
  </div>
);

/** A puzzle's leaderboard, fetched; live keeps it ticking over */
export const PuzzleLeaderboard: FC<{ nytDate: string; live?: boolean }> = ({
  nytDate,
  live = false,
}) => {
  const times = useMiniTimes(nytDate, { live });

  if (times.isPending) return <MiniMessage>loading times…</MiniMessage>;
  if (times.isError)
    return <MiniMessage error>{times.error.message}</MiniMessage>;
  return <Leaderboard times={times.data} live={live} />;
};
