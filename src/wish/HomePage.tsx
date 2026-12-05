import { Link } from '@tanstack/react-router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChevronRight, faPlus } from '@fortawesome/free-solid-svg-icons';
import { useHome } from './api';
import { Avatar, Avatars, Loading, Message, SectionHead, names } from './ui';
import { KINDS, occasionDate } from './words';
import type { ListSummary } from './types';
import type { FC } from 'react';

/** A list on the home page: tap to open it */
const ListCard: FC<{ list: ListSummary }> = ({ list }) => {
  const kind = KINDS.find((k) => k.kind === list.kind)!;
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
        className="press flex items-center gap-3.5 p-4 bg-white border-2 border-ink rounded-sketch shadow-pencil-sm hover:-rotate-1"
      >
        {/* A friend's list wears their face; yours, what kind it is */}
        {list.role === 'giver' && list.admins[0] ? (
          <Avatar user={list.admins[0]} size="lg" />
        ) : (
          <span className="grid place-items-center shrink-0 size-11 bg-blush border-2 border-ink rounded-blob text-lg">
            <FontAwesomeIcon icon={kind.icon} />
          </span>
        )}
        <span className="flex flex-col gap-0.5 flex-1 min-w-0">
          <span className="font-accent font-bold text-2xl leading-none truncate">
            {list.title}
          </span>
          <span className="flex items-center gap-1.5 text-pencil truncate">
            {list.role === 'admin' && <Avatars users={list.admins} />}
            {whose}
            {list.role === 'admin' &&
              ` · ${list.itemCount} ${list.itemCount === 1 ? 'thing' : 'things'}`}
          </span>
          {when && <span className="text-sm text-pencil">{when}</span>}
        </span>
        <FontAwesomeIcon icon={faChevronRight} className="text-pencil" />
      </Link>
    </li>
  );
};

/** For someone with no lists yet: what this is, in three lines */
const Welcome = () => (
  <div className="flex flex-col gap-3 p-5 bg-white border-2 border-ink rounded-sketch">
    <p className="font-accent font-bold text-3xl leading-none">
      make a list, share it, get the right things
    </p>
    <ol className="flex flex-col gap-1.5 text-lg leading-snug list-decimal pl-5">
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
    <div className="flex flex-col gap-6 w-full pb-10">
      <Link
        to="/wish/new"
        className="press flex items-center justify-center gap-2.5 px-6 py-4 font-accent font-bold text-2xl leading-none bg-ink text-paper border-2 border-ink rounded-sketch shadow-pencil hover:-rotate-1"
      >
        <FontAwesomeIcon icon={faPlus} />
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
              <ul className="flex flex-col gap-3">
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
              <ul className="flex flex-col gap-3">
                {home.data.shared.map((list) => (
                  <ListCard key={list.id} list={list} />
                ))}
              </ul>
            )}
          </section>
          {past.length > 0 && (
            <section className="flex flex-col gap-3 opacity-75">
              <SectionHead>past lists</SectionHead>
              <ul className="flex flex-col gap-3">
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
