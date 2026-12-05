import { Link } from '@tanstack/react-router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChevronRight, faPlus } from '@fortawesome/free-solid-svg-icons';
import { useHome } from './api';
import { Avatar, Avatars, Loading, Message, SectionHead, names } from './ui';
import { KINDS, occasionDate, themeOf } from './words';
import type { ListSummary } from './types';
import type { FC } from 'react';
import { cn } from '@/utils';

/** A list on the home page, in its own occasion's colors: tap to open it */
const ListCard: FC<{ list: ListSummary }> = ({ list }) => {
  const kind = KINDS.find((k) => k.kind === list.kind)!;
  const theme = themeOf(list);
  const when = occasionDate(list.date);
  const whose =
    list.role === 'admin'
      ? list.kind === 'someone'
        ? `for ${list.forName}`
        : list.admins.length > 1
          ? `with ${names(list.admins.slice(1))}`
          : 'yours'
      : list.kind === 'someone'
        ? `for ${list.forName}, from ${names(list.admins)}`
        : `from ${names(list.admins)}`;
  return (
    <li>
      <Link
        to="/wish/$id"
        params={{ id: list.id }}
        data-occasion={theme || undefined}
        // Each list wears its occasion: the card is that occasion's page color. One with
        // no occasion of its own is a plain card on the sand page
        className={cn(
          'wish-theme flex items-center gap-3.5 p-4 rounded-3xl transition-[scale] duration-150 active:scale-[0.99]',
          !theme && 'bg-(--w-card)!',
        )}
      >
        {/* A friend's list wears their face; yours, what kind it is */}
        {list.role === 'giver' && list.admins[0] ? (
          <Avatar user={list.admins[0]} size="lg" />
        ) : (
          <span className="grid place-items-center shrink-0 size-11 rounded-full bg-(--w-card) text-(--w-deep)">
            <FontAwesomeIcon icon={kind.icon} />
          </span>
        )}
        <span className="flex flex-col gap-1 flex-1 min-w-0">
          <span className="text-xl leading-tight truncate text-(--w-deep)">
            {list.title}
          </span>
          <span className="flex items-center gap-1.5 text-sm text-(--w-soft) truncate">
            {list.role === 'admin' && list.admins.length > 1 && (
              <Avatars users={list.admins} size="xs" />
            )}
            {whose}
            {list.role === 'admin' &&
              ` · ${list.itemCount} ${list.itemCount === 1 ? 'thing' : 'things'}`}
          </span>
          {when && (
            <span className="text-sm italic text-(--w-soft)">{when}</span>
          )}
        </span>
        <FontAwesomeIcon
          icon={faChevronRight}
          className="text-sm text-(--w-soft)"
        />
      </Link>
    </li>
  );
};

/** For someone with no lists yet: what this is, in three lines */
const Welcome = () => (
  <div className="flex flex-col gap-3 p-5 rounded-3xl bg-(--w-card)">
    <p className="text-2xl leading-tight">
      make a list, share it, <i>get the right things</i>
    </p>
    <ol className="flex flex-col gap-1.5 leading-snug list-decimal pl-5 text-(--w-soft)">
      <li>
        answer six quick questions: who it's for, the occasion, who sees it.
      </li>
      <li>add what's wanted, with links if you like.</li>
      <li>
        friends claim things so nothing doubles up, and you can keep it a
        surprise.
      </li>
    </ol>
  </div>
);

const HomePage = () => {
  const home = useHome();
  // Yours whose day has passed sit at the bottom; friends' that have ended aren't sent
  const current = home.data?.mine.filter((l) => !l.ended) ?? [];
  const past = home.data?.mine.filter((l) => l.ended) ?? [];

  return (
    <div className="flex flex-col gap-7 w-full pt-2 pb-10">
      <Link
        to="/wish/new"
        className="flex items-center justify-center gap-2.5 px-6 py-4 rounded-full bg-(--w-ink) text-(--w-cream) text-lg transition-[background-color,scale] duration-150 hover:bg-[#463d36] active:scale-[0.99]"
      >
        <FontAwesomeIcon icon={faPlus} className="text-sm" />
        make a new list
      </Link>

      {home.isPending && <Loading />}
      {home.isError && <Message error>{home.error.message}</Message>}
      {home.data && (
        <>
          {home.data.mine.length === 0 && <Welcome />}
          {current.length > 0 && (
            <section className="flex flex-col gap-3">
              <SectionHead>your lists</SectionHead>
              <ul className="flex flex-col gap-2.5">
                {current.map((list) => (
                  <ListCard key={list.id} list={list} />
                ))}
              </ul>
            </section>
          )}
          <section className="flex flex-col gap-3">
            <SectionHead>from friends</SectionHead>
            {home.data.shared.length === 0 ? (
              <Message>
                no friends' lists yet. when a friend shares one with you, it
                shows up here.
              </Message>
            ) : (
              <ul className="flex flex-col gap-2.5">
                {home.data.shared.map((list) => (
                  <ListCard key={list.id} list={list} />
                ))}
              </ul>
            )}
          </section>
          {past.length > 0 && (
            <section className="flex flex-col gap-3 opacity-70">
              <SectionHead>past lists</SectionHead>
              <ul className="flex flex-col gap-2.5">
                {past.map((list) => (
                  <ListCard key={list.id} list={list} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
};

export default HomePage;
