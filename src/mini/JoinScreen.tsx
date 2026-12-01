import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faUserGroup } from '@fortawesome/free-solid-svg-icons';
import { useJoinMini, useMiniFriends } from './api';
import { MiniLoading, MiniMessage } from './MiniMessage';
import { SectionHead } from './paper';
import ProfilePic from './ProfilePic';
import type { FC } from 'react';
import type { User } from '@/api/Api';
import Button from '@/components/Button';
import { cn } from '@/utils';

/**
 * The name as a crossword: LATE down the left, crossing EDITION along the bottom at its E,
 * the letters typing themselves in
 */
const NameCrossword = () => {
  const squares: Array<{
    row: number;
    col: number;
    letter: string;
    number?: number;
  }> = [
    ...[...'LATE'].map((letter, row) => ({ row, col: 0, letter })),
    ...[...'DITION'].map((letter, i) => ({ row: 3, col: i + 1, letter })),
  ];
  squares[0].number = 1;
  squares[3].number = 2;
  return (
    <div
      role="img"
      aria-label="Late Edition, as a crossword"
      className="grid grid-cols-7 w-full max-w-80"
    >
      {squares.map(({ row, col, letter, number }, i) => (
        <span
          key={`${row}-${col}`}
          style={{ gridRow: row + 1, gridColumn: col + 1 }}
          className={cn(
            'relative grid place-items-center aspect-square -mt-0.5 -ml-0.5 bg-white border-2 border-ink font-accent font-bold text-[clamp(1.4rem,7.5vw,2rem)]',
            // The crossing square, where the two words share their E
            row === 3 && col === 0 && 'bg-butter',
          )}
        >
          {number && (
            <span className="absolute top-0.5 left-1 font-accent text-xs leading-none">
              {number}
            </span>
          )}
          <span
            className="news-letter-in"
            style={{ animationDelay: `${0.2 + i * 0.08}s` }}
          >
            {letter}
          </span>
        </span>
      ))}
    </div>
  );
};

const FriendsIn: FC<{ friends: Array<User> }> = ({ friends }) =>
  friends.length === 0 ? (
    <p className="text-pencil">
      none of your friends are in yet — be the first.
    </p>
  ) : (
    <ul className="flex flex-wrap gap-x-4 gap-y-2">
      {friends.map((friend) => (
        <li key={friend.id} className="flex flex-col items-center gap-1 w-14">
          <ProfilePic user={friend} size="lg" />
          <span className="w-full text-sm text-center truncate">
            {friend.username}
          </span>
        </li>
      ))}
    </ul>
  );

/** What Late Edition is, who's already playing, and the way in */
const JoinScreen = () => {
  const friends = useMiniFriends();
  const join = useJoinMini();

  return (
    // The frame holds still, so this scrolls inside it if it has to
    <div className="flex flex-col gap-6 self-stretch -mx-4 px-4 pb-2 overflow-y-auto overscroll-contain">
      <section className="flex flex-col items-center gap-4 pt-3">
        <NameCrossword />
        <p className="font-accent font-bold text-2xl leading-tight text-center text-balance">
          a tiny crossword every day. race your friends.
        </p>
      </section>
      <Button
        className="w-full"
        disabled={join.isPending}
        onClick={() => join.mutate()}
      >
        join late edition
      </Button>
      {join.isError && (
        <MiniMessage error>
          couldn&apos;t join: {join.error.message}
        </MiniMessage>
      )}
      <section className="flex flex-col gap-3">
        <SectionHead>
          <FontAwesomeIcon icon={faUserGroup} />
          <span>friends in</span>
        </SectionHead>
        {friends.isPending ? (
          <MiniLoading />
        ) : friends.isError ? (
          <MiniMessage error>{friends.error.message}</MiniMessage>
        ) : (
          <FriendsIn friends={friends.data.friends} />
        )}
      </section>
    </div>
  );
};

export default JoinScreen;
