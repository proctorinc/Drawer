import { useJoinMini, useMiniFriends } from './api';
import { MiniMessage } from './MiniMessage';
import { Kicker, SectionHead } from './paper';
import ProfilePic from './ProfilePic';
import type { FC } from 'react';
import type { User } from '@/api/Api';
import Button from '@/components/Button';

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
    <div className="flex flex-col gap-5 self-stretch -mx-4 px-4 pb-2 overflow-y-auto overscroll-contain">
      <section className="flex flex-col gap-2 pt-2">
        <Kicker>now taking readers</Kicker>
        <h1 className="font-accent font-bold text-4xl leading-none text-balance">
          the nyt mini, a month late
        </h1>
        <p className="text-pencil">
          every day, the mini that ran in the times 30 days ago. play it with
          your friends, and race each other&apos;s times.
        </p>
      </section>
      <section className="flex flex-col gap-3">
        <SectionHead>friends already in</SectionHead>
        {friends.isPending ? (
          <MiniMessage>loading…</MiniMessage>
        ) : friends.isError ? (
          <MiniMessage error>{friends.error.message}</MiniMessage>
        ) : (
          <FriendsIn friends={friends.data.friends} />
        )}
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
    </div>
  );
};

export default JoinScreen;
