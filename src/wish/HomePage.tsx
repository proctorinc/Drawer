import { Link } from '@tanstack/react-router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faBell,
  faChevronRight,
  faListUl,
} from '@fortawesome/free-solid-svg-icons';
import { useHome } from './api';
import {
  HeaderActions,
  ListFace,
  ListTitle,
  Loading,
  Message,
  PlusIcon,
  SectionHead,
  listFaces,
  listOwners,
  names,
} from './ui';
import { KINDS, countdownLeft, occasionDay } from './words';
import type { ListSummary } from './types';
import type { FC } from 'react';
import useAuth from '@/auth/hooks/useAuth';

/** A list on the home page: tap to open it */
const ListCard: FC<{ list: ListSummary; index: number }> = ({
  list,
  index,
}) => {
  const myId = useAuth().user?.id;
  const kind = KINDS.find((k) => k.kind === list.kind)!;
  const when = countdownLeft(list.date);
  // A list for a friend: they're who it's for, not one of who it's by
  const from = list.admins.filter((a) => a.id !== list.forUser?.id);
  const whose =
    list.role === 'admin'
      ? list.kind === 'someone'
        ? `for ${list.forUser?.id === myId ? 'you' : list.forName}`
        : listOwners(list).length > 1
          ? `with ${names(listOwners(list).filter((a) => a.id !== myId))}`
          : 'yours'
      : list.kind === 'someone'
        ? `for ${list.forName}, by ${names(from, 'and')}`
        : `by ${names(listOwners(list), 'and')}`;
  return (
    // The lists come in one after another
    <li
      className="wish-in min-w-0"
      style={{ animationDelay: `${Math.min(index, 10) * 40}ms` }}
    >
      <Link
        to="/wish/$id"
        params={{ id: list.id }}
        className="wish-press [--press:0.985] flex items-center gap-3.5 p-4 rounded-3xl bg-(--w-card) hover:bg-(--w-banner)"
      >
        {/* A list wears the face of who it's for; one with none, what kind it is */}
        {listFaces(list).length > 0 ? (
          <ListFace users={listFaces(list)} />
        ) : (
          <span className="grid place-items-center shrink-0 size-11 rounded-full bg-(--w-card) text-(--w-deep)">
            <FontAwesomeIcon icon={kind.icon} />
          </span>
        )}
        <span className="flex flex-col gap-1 flex-1 min-w-0">
          <span className="text-xl leading-tight truncate text-(--w-deep)">
            <ListTitle list={list} />
          </span>
          {/* Wraps to a second line when it's long, breaking between its parts, each
              of which stays whole; the dot stays at the end of the line it ends */}
          <span className="text-sm leading-snug text-(--w-soft) line-clamp-2">
            {whose}
            <span className="whitespace-nowrap">{' ·'}</span>{' '}
            <span className="whitespace-nowrap">
              {`${list.itemCount} ${list.itemCount === 1 ? 'thing' : 'things'}`}
              {when && ' ·'}
            </span>
            {when && (
              <>
                {' '}
                <span
                  title={occasionDay(list.date)}
                  className="whitespace-nowrap"
                >
                  {when}
                </span>
              </>
            )}
          </span>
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
      <li>answer a few questions.</li>
      <li>add things.</li>
      <li>friends claim gifts, so nothing doubles up.</li>
    </ol>
  </div>
);

const HomePage = () => {
  const home = useHome();
  // Yours whose day has passed sit at the bottom; friends' that have ended aren't sent
  const current = home.data?.mine.filter((l) => !l.ended) ?? [];
  const past = home.data?.mine.filter((l) => l.ended) ?? [];

  if (home.isPending) return <Loading />;
  return (
    <div className="wish-page flex flex-col gap-7 w-full pt-2 pb-28 sm:pb-10">
      {/* Everything you hear from Wishlist, list by list */}
      <HeaderActions>
        <Link
          to="/wish/notifications"
          aria-label="notifications"
          title="notifications"
          className="wish-press grid place-items-center size-9 rounded-full bg-(--w-card) text-sm hover:bg-(--w-banner)"
        >
          <FontAwesomeIcon icon={faBell} />
        </Link>
      </HeaderActions>
      {/* On a phone it floats in the corner, in thumb's reach, over the lists */}
      <Link
        to="/wish/new"
        aria-label="make a new list"
        className="wish-fab sm:hidden fixed right-4 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-20 flex items-center justify-center h-15 px-5 rounded-full bg-(--w-ink) text-(--w-cream) text-lg shadow-lg wish-press hover:bg-[#463d36]"
      >
        <PlusIcon icon={faListUl} className="text-xl" />
      </Link>
      <Link
        to="/wish/new"
        aria-label="make a new list"
        className="hidden sm:flex items-center justify-center h-15 px-7 self-start rounded-full bg-(--w-ink) text-(--w-cream) text-lg wish-press [--press:0.98] hover:bg-[#463d36]"
      >
        <PlusIcon icon={faListUl} className="text-xl" />
      </Link>

      {home.isError && <Message error>{home.error.message}</Message>}
      {home.data && (
        <>
          {home.data.mine.length === 0 && <Welcome />}
          {current.length > 0 && (
            <section className="flex flex-col gap-3">
              <SectionHead>your lists</SectionHead>
              <ul className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
                {current.map((list, i) => (
                  <ListCard key={list.id} list={list} index={i} />
                ))}
              </ul>
            </section>
          )}
          <section className="flex flex-col gap-3">
            <SectionHead>from friends</SectionHead>
            {home.data.shared.length === 0 ? (
              <Message>no friends' lists yet.</Message>
            ) : (
              <ul className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
                {home.data.shared.map((list, i) => (
                  <ListCard
                    key={list.id}
                    list={list}
                    index={current.length + i}
                  />
                ))}
              </ul>
            )}
          </section>
          {past.length > 0 && (
            <section className="flex flex-col gap-3 opacity-70">
              <SectionHead>past lists</SectionHead>
              <ul className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
                {past.map((list, i) => (
                  <ListCard
                    key={list.id}
                    list={list}
                    index={current.length + i + 2}
                  />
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
