import { Children, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, getRouteApi, useRouterState } from '@tanstack/react-router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowDownWideShort,
  faBagShopping,
  faCalendarDay,
  faCheck,
  faChevronDown,
  faCommentDots,
  faEye,
  faEyeSlash,
  faGear,
  faGift,
  faLightbulb,
  faLink,
  faListUl,
  faPen,
  faShareNodes,
  faStar,
  faStore,
} from '@fortawesome/free-solid-svg-icons';
import { BAR_FILL, FIXED_COVER, ListCover, coverFor } from './Cover';
import { isNotFound, useAddItems, useList, useRemoveItem } from './api';
import {
  AddThings,
  STAND_IN_WASH,
  isSearchPicture,
  isStandIn,
  seedAddThings,
} from './AddThings';
import {
  AnswerQuestions,
  askable,
  askedCount,
  openCount,
} from './AnswerQuestions';
import { CategoryArt } from './CategoryArt';
import { detailTags } from './questions';
import { BOUGHT_BAR, ItemSheet } from './ItemSheet';
import { BellButton, TitleBell } from './Notify';
import { useSheetParam } from './sheetParam';
import { MARK } from './brand';
import { LinkedText } from './LinkedText';
import {
  Avatar,
  Avatars,
  Chip,
  FadeImg,
  HEADER_ACTIONS,
  HeaderActions,
  IconButton,
  ItemImage,
  Kicker,
  Loading,
  Message,
  SectionHead,
  StoreLogo,
  UnderHeader,
  firstName,
  forWhomOf,
  listFaces,
  listOwners,
  names,
  useConfirm,
  useListTitle,
} from './ui';
import { byStore, storeOf } from './stores';
import { countdown, countdownShort, occasionDay, youAll } from './words';
import {
  calm,
  isFresh,
  mark,
  useMoment,
  useMomentUp,
  useNote,
  useSettled,
} from './motion';
import * as sound from './sound';
import type { SheetSearch } from './sheetParam';
import type { AdminsSee, Item, ItemInput, WishList } from './types';
import type { User } from '@/api/Api';
import type {
  FC,
  KeyboardEvent as ReactKeyboardEvent,
  ReactNode,
  RefObject,
} from 'react';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import useAuth from '@/auth/hooks/useAuth';
import { cn } from '@/utils';

const route = getRouteApi('/wish/$id');

/** Who the list's gifts are for, as a giver would say it */
const recipient = (list: WishList) =>
  list.kind === 'someone'
    ? list.forName
    : list.kind === 'us'
      ? names(listOwners(list))
      : list.admins[0]
        ? firstName(list.admins[0])
        : 'them';

/**
 * What one of a list's admins sees of what's bought: their own adminSees, but the maker of
 * a list for someone always sees everything
 */
const seesOf = (list: WishList, admin: User): AdminsSee =>
  list.kind === 'someone' && admin.id === list.createdBy
    ? 'everything'
    : (list.adminSees[admin.id] ?? 'nothing');

/** Who of a list's admins sees what: just what's taken, or nothing at all */
const seeing = (list: WishList, see: AdminsSee) =>
  list.admins.filter((a) => seesOf(list, a) === see);

/** Who a list's claims are kept from: whoever running it doesn't see who's getting what */
const keptFrom = (list: WishList) =>
  list.admins.filter((a) => seesOf(list, a) !== 'everything');

/** Whether everyone running the list sees who's getting what */
const allSee = (list: WishList) => keptFrom(list).length === 0;

/**
 * Who sees what friends post as bought off the list, said plainly: it's kept from whoever
 * running it has the surprise on, and shown to the rest
 */
const boughtSeenBy = (list: WishList) => {
  const kept = keptFrom(list);
  if (kept.length > 0)
    return {
      hidden: true,
      text: `${names(kept)} can't see these. it's a surprise.`,
    };
  // Nothing's a surprise: everyone running it sees what's bought, these included
  const who =
    list.kind === 'someone' && !list.forUser
      ? names(list.admins)
      : list.kind === 'someone'
        ? list.forName
        : recipient(list);
  return {
    hidden: false,
    text: `${who} can see these. this list isn't a surprise.`,
  };
};

/** The line saying who sees friends' bought posts, with an eye to match */
const BoughtSeenBy: FC<{ list: WishList }> = ({ list }) => {
  const { hidden, text } = boughtSeenBy(list);
  return (
    <p
      className={cn(
        'flex items-center gap-2 px-3 py-2 rounded-xl text-sm',
        hidden
          ? 'bg-(--w-plate) text-(--w-soft)'
          : 'bg-(--w-rose) text-(--w-cream)',
      )}
    >
      <FontAwesomeIcon icon={hidden ? faEyeSlash : faEye} className="text-xs" />
      {text}
    </p>
  );
};

/** The site's address for the list, to send to people */
const shareURL = (id: string) => `${window.location.origin}/wish/${id}`;

/** "Robin's birthday" with its last word in italics, the way the list's name is set */
const Title: FC<{ list: WishList }> = ({ list }) => {
  const title = useListTitle(list);
  const words = title.trim().split(/\s+/);
  if (words.length < 2) return <>{title}</>;
  return (
    <>
      {words.slice(0, -1).join(' ')} <i>{words[words.length - 1]}</i>
    </>
  );
};

/**
 * Whether the page has scrolled the list's name up under the top bar, so the bar can
 * carry it instead
 */
const useScrolledPast = (
  ref: RefObject<HTMLElement | null>,
  /** Past once this edge of it is up under the bar: its top (as it starts under), or its bottom (all of it) */
  edge: 'top' | 'bottom' = 'top',
) => {
  const [past, setPast] = useState(false);
  useEffect(() => {
    const check = () => {
      const el = ref.current;
      const bar = document.getElementById(HEADER_ACTIONS)?.closest('header');
      if (!el || !bar) return;
      setPast(
        el.getBoundingClientRect()[edge] < bar.getBoundingClientRect().bottom,
      );
    };
    check();
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    return () => {
      window.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
    };
  }, [ref, edge]);
  return past;
};

/** The list's name and who it's for, slid down under the top bar once scrolled past */
const StuckTitle: FC<{
  list: WishList;
  byline: string;
  shown: boolean;
}> = ({ list, byline, shown }) => (
  <UnderHeader>
    <div
      aria-hidden={!shown}
      // Tucked away, its countdown can't be tabbed to
      inert={!shown}
      className={cn(
        'grid transition-[grid-template-rows] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)]',
        shown ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
      )}
    >
      <div className="overflow-hidden">
        <div
          className={cn(
            'flex items-center gap-2.5 px-4 sm:px-6 lg:px-8 pt-1 pb-2.5 border-b border-(--w-line)/50 transition-[opacity,translate] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
            shown ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2',
          )}
        >
          <Avatars users={listFaces(list)} />
          <span className="flex flex-col flex-1 min-w-0">
            <span className="text-lg leading-tight text-(--w-deep) truncate">
              <Title list={list} />
            </span>
            <span className="text-sm leading-tight text-(--w-soft) truncate">
              {byline}
            </span>
          </span>
          {/* How long's left, on the right, so it's still in sight scrolled down */}
          <span className="shrink-0">
            <Countdown date={list.date} ended={list.ended} short />
          </span>
        </div>
      </div>
    </div>
  </UnderHeader>
);

/** The list's link, to send around: the phone's share sheet, or copied */
const useShareList = (list: WishList) => {
  const title = useListTitle(list);
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = shareURL(list.id);
    // Not every browser has a share sheet, whatever the types say
    if ('share' in navigator) {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        // Closed the sheet, or it can't share: copy instead
      }
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };
  return { share, copied };
};

/**
 * Sharing and settings, small in the top bar: the runners' tools. A list only for friends
 * picked has no link to send unless its link is shared; one for all their friends says
 * first who the link will work for.
 */
const ListTools: FC<{ list: WishList }> = ({ list }) => {
  const { share, copied } = useShareList(list);
  const confirm = useConfirm();
  const myId = useAuth().user?.id ?? '';
  const others = list.admins.filter((a) => a.id !== myId);
  const canShare = list.linkShared || list.visibility === 'friends';
  const shareIt = async () => {
    if (
      !list.linkShared &&
      !(await confirm({
        title: 'only friends can open it',
        message:
          others.length > 0
            ? `link sharing is off, so the link only works for your friends and ${names(others)}'s. to send it to anyone, turn on “anyone with the link” in settings.`
            : 'link sharing is off, so the link only works for your friends. to send it to anyone, turn on “anyone with the link” in settings.',
        confirmLabel: 'share it anyway',
        cancelLabel: 'never mind',
      }))
    )
      return;
    await share();
  };
  return (
    <>
      {canShare && (
        <IconButton
          icon={copied ? faCheck : faShareNodes}
          label={copied ? 'link copied' : 'share the link'}
          onClick={() => void shareIt()}
        />
      )}
      <Link
        to="/wish/$id/settings"
        params={{ id: list.id }}
        aria-label="list settings"
        title="list settings"
        className="wish-press grid place-items-center size-9 rounded-full bg-(--w-card) text-sm hover:bg-(--w-banner)"
      >
        <FontAwesomeIcon icon={faGear} />
      </Link>
    </>
  );
};

/**
 * The fine print, in one small italic line under the byline: for its runners, who
 * sees it and how much they'll see of what's claimed; for a giver, what the list's
 * people won't see
 */
const listFacts = (list: WishList) => {
  // Kept from who it's for altogether, said first so it's never missed: its runners
  // know, and givers know to keep it quiet
  const hidden =
    list.kind === 'someone' && list.hiddenFromThem
      ? `hidden from ${list.forName} · `
      : '';
  if (list.role === 'admin') {
    const you = list.kind === 'someone' ? 'you' : youAll(list.admins.length);
    const friends =
      list.visibility === 'chosen'
        ? `just ${names(list.viewers)}`
        : 'your friends';
    const seenBy =
      list.visibility === 'none'
        ? list.linkShared
          ? 'just people with the link can see it'
          : `only ${youAll(list.admins.length)} can see it`
        : list.linkShared
          ? `${friends} and anyone with the link can see it`
          : `${friends} can see it`;
    const claims =
      list.youSee === 'nothing'
        ? `${you} won't see what's taken or who's getting it`
        : list.youSee === 'taken'
          ? `${you}'ll see what's taken, not by whom`
          : `${you} see who's getting what`;
    // Whoever sees it all on a list for someone, told what the others running it see
    const nothing = seeing(list, 'nothing');
    const taken = seeing(list, 'taken');
    const theirs =
      list.kind === 'someone' && list.youSee === 'everything'
        ? (nothing.length > 0 ? ` · ${names(nothing)} won't` : '') +
          (taken.length > 0
            ? ` · ${names(taken)} just ${taken.length === 1 ? 'sees' : 'see'} what's taken`
            : '')
        : '';
    return `${hidden}${seenBy} · ${claims}${theirs}`;
  }
  if (list.ended) return '';
  return hidden + givenFacts(list);
};

/** For a giver, how much the list's people see of what's claimed */
const givenFacts = (list: WishList) => {
  const others = keptFrom(list);
  if (allSee(list)) return `${names(list.admins)} can see who's getting what`;
  const nothing = seeing(list, 'nothing');
  const taken = seeing(list, 'taken');
  if (list.kind === 'someone') {
    const sees = `${names(list.admins.filter((a) => !others.includes(a)))} can see who's getting what`;
    return (
      sees +
      (nothing.length > 0 ? `, not ${names(nothing)}` : '') +
      (taken.length > 0 ? `; ${names(taken)} just what's taken` : '')
    );
  }
  // One answer for everyone it's for, said of them all
  if (nothing.length === list.admins.length)
    return `${recipient(list)} won't see who's getting what`;
  if (taken.length === list.admins.length)
    return `${recipient(list)} can see what's taken, not by whom`;
  const all = seeing(list, 'everything');
  return [
    nothing.length > 0 && `${names(nothing)} won't see who's getting what`,
    taken.length > 0 && `${names(taken)} can see what's taken, not by whom`,
    all.length > 0 && `${names(all)} can see who's getting what`,
  ]
    .filter(Boolean)
    .join('; ');
};

/**
 * Who's getting a thing, small on its card: the sheet it opens says more and has the
 * button
 */
const CardClaim: FC<{ item: Item }> = ({ item }) => {
  const claim = item.claim;
  if (!claim) return null;
  if (!claim.by)
    // One of its runners who only sees that it's taken
    return (
      <span className="self-start mt-1 px-2.5 py-1 rounded-full bg-(--w-chip) text-sm italic text-(--w-soft)">
        taken
      </span>
    );
  return (
    <span className="flex items-center gap-1.5 pt-1 text-sm text-(--w-soft)">
      <Avatar user={claim.by} size="xs" />
      {item.extra
        ? claim.mine
          ? 'you got this'
          : `${firstName(claim.by)} got this`
        : claim.mine
          ? "you're getting it"
          : `${firstName(claim.by)} got it`}
      {!item.extra && <FontAwesomeIcon icon={faCheck} className="text-xs" />}
    </span>
  );
};

/** Search pictures run from 4:3 wide to 4:5 tall: a little room for tall things, no more */
const searchShape = (shape: number) => Math.min(4 / 3, Math.max(4 / 5, shape));

const ItemCard: FC<{ list: WishList; item: Item }> = ({ list, item }) => {
  // Tapped, it opens up: a drawer on a phone, a sheet on a wide screen
  // Opened up, it's ?sheet=item-<id>: back closes it, and a link opens it
  const opened = useSheetParam(`item-${item.id}`);
  const [noPicture, setNoPicture] = useState(false);
  // A searched-for picture's own shape (width over height), once it's in
  const [shape, setShape] = useState<number | null>(null);
  const remove = useRemoveItem(list.id);
  const note = useNote();
  // Taken off: the card fades away first, then it goes
  const [leaving, setLeaving] = useState(false);
  const takeOff = () => {
    setLeaving(true);
    window.setTimeout(
      () =>
        remove.mutate(item.id, {
          onSuccess: () => {
            sound.removed();
            note('taken off the list');
          },
          onError: () => setLeaving(false),
        }),
      calm() ? 0 : 240,
    );
  };
  // Someone else has it: it fades back so the open ones stand out
  const othersHaveIt =
    !!item.claim && !item.claim.mine && list.role === 'giver';
  // Just bought here: under the moment it waits, then the line draws through as it goes
  const momentUp = useMomentUp();
  const justBought = isBought(item) && isFresh(`bought:${item.id}`, 15_000);
  const struck = isBought(item) && !(justBought && momentUp);
  const justAdded = isFresh(`added:${item.id}`);
  const justChanged = isFresh(`changed:${item.id}`);
  // A searched-for picture of a thing without a link shows the kind of thing, not the
  // thing: the app's flower sits small in its corner and a petal wash rises from its
  // bottom to say so. One for a thing with a link is the very thing, and shows plain.
  // With no picture at all, the plate holds a drawing of its kind instead.
  const showsPicture = !!item.image && !item.drawn && !noPicture;
  const guessed = showsPicture && isSearchPicture(item.image);
  const standIn = guessed && isStandIn(item);
  const hasPicture = showsPicture && !guessed;

  // Every card has a picture up top and its name underneath; a thing without a
  // picture of its own gets the plate where its picture would be
  const plate = hasPicture ? (
    <ItemImage src={item.image} onMissing={() => setNoPicture(true)} />
  ) : (
    <div
      className={cn(
        'relative grid place-items-center overflow-hidden rounded-2xl bg-(--w-plate)',
        !(guessed && shape) && 'aspect-[4/3]',
      )}
      // A search picture keeps near its own shape, from 4:3 down to a little taller
      // than square, so tall things aren't cropped to a sliver
      style={guessed && shape ? { aspectRatio: searchShape(shape) } : undefined}
    >
      {guessed ? (
        <>
          <FadeImg
            key={item.image}
            src={item.image}
            alt={standIn ? 'a picture of something like it' : ''}
            loading="lazy"
            referrerPolicy="no-referrer"
            onShown={(img) =>
              img.naturalHeight > 0 &&
              setShape(img.naturalWidth / img.naturalHeight)
            }
            onError={() => setNoPicture(true)}
            className="absolute inset-0 size-full object-cover bg-white"
          />
          {/* The app's flower, small in the corner, over a petal wash: a stand-in, not
              the very thing */}
          {standIn && (
            <>
              <span
                aria-hidden
                className="absolute inset-0 pointer-events-none"
                style={{ background: STAND_IN_WASH }}
              />
              <img
                src={MARK}
                alt=""
                className="absolute bottom-2 right-2 size-6 opacity-85"
              />
            </>
          )}
        </>
      ) : (
        <CategoryArt category={item.category} className="w-2/5 max-w-28" />
      )}
    </div>
  );

  // On a list for more than one person, which of them it's for
  const forWhom = forWhomOf(list, item);
  // Still a friend's idea, or one the list took on: either way, it's their credit
  const ideaOf = item.ideaFrom ?? (item.extra ? null : item.suggestedBy);

  return (
    // Bought, it's done: the whole card fades back
    <div
      className={cn(
        'relative transition-opacity duration-500',
        struck && 'opacity-55',
        leaving && 'wish-leave',
      )}
    >
      {item.starred && (
        <span className="absolute -top-2.5 left-3 z-10 flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-(--w-rose) text-(--w-cream) text-xs italic">
          <FontAwesomeIcon icon={faStar} className="text-[0.6rem]" />
          must have
        </span>
      )}
      <div
        className={cn(
          'wish-card relative flex flex-col p-[7px] rounded-[1.4rem] bg-(--w-card) hover:bg-(--w-banner)',
          othersHaveIt && !struck && 'opacity-60',
          justAdded ? 'wish-arrive' : justChanged && 'wish-touched',
        )}
      >
        {/* The whole card is one pressable, laid over it: it opens the thing up, with
            everything about it and what you can do */}
        <button
          type="button"
          aria-label={`open “${item.name}”`}
          aria-haspopup="dialog"
          className="wish-hit absolute inset-0 z-[1] rounded-[1.4rem] cursor-pointer"
          onClick={() => opened.open()}
        />
        {plate}
        <div className="flex flex-col gap-1 px-1.5 pt-2.5 pb-1">
          <p
            title={item.name}
            className="leading-snug break-words line-clamp-3"
          >
            <span
              className={cn(
                isBought(item) && 'wish-strike',
                justBought && (momentUp ? 'is-waiting' : 'is-drawing'),
              )}
            >
              {item.name}
            </span>
            {item.quantity > 1 && (
              <span
                aria-label={`${item.quantity} of them`}
                className="inline-block ml-1.5 px-2 rounded-full bg-(--w-chip) text-sm leading-normal align-[0.1em]"
              >
                ×{item.quantity}
              </span>
            )}
          </p>
          {forWhom && (
            <p className="flex items-center gap-1.5 min-w-0 text-sm text-(--w-soft)">
              <Avatar user={forWhom} size="xs" />
              <span className="truncate">for {firstName(forWhom)}</span>
            </p>
          )}
          {(item.price || item.url) && (
            <p className="flex items-center gap-2 min-w-0 text-sm">
              {item.price && <span className="shrink-0">{item.price}</span>}
              {item.url && (
                <span className="flex items-center gap-1 min-w-0 text-(--w-soft)">
                  <StoreLogo store={storeOf(item.url)} />
                  <span className="truncate">{storeOf(item.url).name}</span>
                </span>
              )}
            </p>
          )}
          {/* Its answered questions: what a giver needs to get the right one */}
          {detailTags(item.details, item.category).length > 0 && (
            <ul aria-label="details" className="flex flex-wrap gap-1">
              {detailTags(item.details, item.category).map((tag) => (
                <li
                  key={tag}
                  className="px-2 py-0.5 rounded-full bg-(--w-rose) text-(--w-cream) text-xs leading-snug break-words"
                >
                  {tag}
                </li>
              ))}
            </ul>
          )}
          {item.note && (
            <p className="line-clamp-3 text-sm leading-snug italic text-(--w-soft) break-words">
              <LinkedText text={item.note} small />
            </p>
          )}
          {ideaOf && (
            <p className="flex items-center gap-1.5 text-xs italic text-(--w-soft)">
              <FontAwesomeIcon icon={faLightbulb} />
              {firstName(ideaOf)}'s idea
            </p>
          )}
          <CardClaim item={item} />
          {remove.isError && <Message error>{remove.error.message}</Message>}
        </div>
      </div>
      {opened.shown && (
        <ItemSheet
          list={list}
          item={item}
          gone={opened.gone}
          onClose={(then) => {
            opened.closed();
            if (then === 'remove') takeOff();
          }}
        />
      )}
    </div>
  );
};

/** Columns for the cards at each width: two on a phone, up to five on a desktop */
const COLUMN_QUERIES: Array<[string, number]> = [
  ['(min-width: 1280px)', 5],
  ['(min-width: 1024px)', 4],
  ['(min-width: 640px)', 3],
];
const columnsNow = () =>
  COLUMN_QUERIES.find(([q]) => window.matchMedia(q).matches)?.[1] ?? 2;

const useColumns = () => {
  const [columns, setColumns] = useState(columnsNow);
  useEffect(() => {
    const lists = COLUMN_QUERIES.map(([q]) => window.matchMedia(q));
    const update = () => setColumns(columnsNow());
    lists.forEach((l) => l.addEventListener('change', update));
    return () => lists.forEach((l) => l.removeEventListener('change', update));
  }, []);
  return columns;
};

/**
 * Cards in columns, Pinterest style: each column stacks its own, so no card stretches
 * to match its neighbor. They're dealt across the columns in turn, so the order picked
 * still reads across the page.
 */
const Masonry: FC<{ children: ReactNode; label?: string }> = ({
  children,
  label,
}) => {
  // Each card rises in a beat after the one before it, in reading order; a card that
  // moves columns (the list re-sorted) rises in again where it lands
  const cards = Children.toArray(children).map((card, i) => (
    <div
      key={(card as { key?: string }).key ?? i}
      className="wish-in"
      style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }}
    >
      {card}
    </div>
  ));
  const columns = useColumns();
  return (
    <div aria-label={label} className="flex items-start gap-2.5 sm:gap-4 pt-2">
      {Array.from({ length: columns }, (_, side) => (
        <div key={side} className="flex flex-col flex-1 min-w-0 gap-4">
          {cards.filter((_card, i) => i % columns === side)}
        </div>
      ))}
    </div>
  );
};

type AddMode = 'item' | 'gift';

/** Each way in's sheet, in the URL as ?sheet=… so back closes it */
const ADD_SHEETS: Record<AddMode, string> = {
  item: 'add',
  gift: 'gift',
};

const ADD_MODES: Record<
  AddMode,
  {
    icon: IconDefinition;
    /** A small plus before the icon: + present, adding to the list */
    plus?: boolean;
    open: string;
    heading: string;
    placeholder: string;
    submit: (n: number) => string;
  }
> = {
  item: {
    icon: faGift,
    plus: true,
    open: 'add things',
    heading: 'add things',
    placeholder: 'type or paste a list',
    submit: (n) => (n === 1 ? 'add it' : `add ${n} things`),
  },
  // A giver's way to say they already got something that isn't on the list, so nobody
  // doubles up. Not an idea for the list: it's bought.
  gift: {
    icon: faBagShopping,
    open: 'bought something not on the list?',
    heading: 'something you bought',
    placeholder: 'what you got, or a link',
    submit: (n) => (n === 1 ? 'post it as bought' : `post ${n} as bought`),
  },
};

/** Things just added, gone through one at a time in their sheet to set them up */
type SetUpRun = { ids: Array<number>; at: number; dir: 1 | -1 };

/**
 * Things to put on the list (an admin's), or what a giver already bought that isn't on it,
 * posted so nobody else gets it too. Opens a sheet you can paste a whole list into. Added
 * to the list, a moment says so, then the first one opens up to set up, with arrows on
 * to the rest.
 */
const AddItem: FC<{
  list: WishList;
  mode: AddMode;
  floating?: boolean;
  buttonless?: boolean;
}> = ({ list, mode, floating, buttonless }) => {
  const add = useAddItems(list.id);
  const play = useMoment();
  const note = useNote();
  const { icon, plus, open, heading, placeholder, submit } = ADD_MODES[mode];
  const got = mode === 'gift';
  const remove = useRemoveItem(list.id);

  // Setting up what was just added: its own sheet (?sheet=setup), stepping through them
  // (The bought-something way in has none: it's posted as bought, nothing to set up)
  const setUp = useSheetParam(got ? () => false : 'setup');
  const [run, setRun] = useState<SetUpRun | null>(null);
  // Waits for the add sheet to be out of the URL, so its closing doesn't take this with it
  const [queued, setQueued] = useState<Array<number> | null>(null);
  const urlSheet = useRouterState({
    select: (s) => (s.location.search as SheetSearch).sheet,
  });
  useEffect(() => {
    if (!queued || urlSheet) return;
    setRun({ ids: queued, at: 0, dir: 1 });
    setQueued(null);
    setUp.open();
  }, [queued, urlSheet]);
  const ids =
    run?.ids.filter((id) => list.items.some((i) => i.id === id)) ?? [];
  const at = Math.min(run?.at ?? 0, ids.length - 1);
  const current = list.items.find((i) => i.id === ids[at]);
  // Nothing to set up (a reload, or they were all taken off meanwhile): it just goes
  useEffect(() => {
    if (setUp.shown && !setUp.gone && !current) {
      setUp.closed();
      setRun(null);
    }
  }, [setUp.shown, setUp.gone, current]);

  const post = async (items: Array<ItemInput>) => {
    const before = new Set(list.items.map((i) => i.id));
    const done = add.mutateAsync(items.map((i) => ({ ...i, extra: got })));
    // On the list: a moment says so, and as it goes the first one opens up
    let gone = () => {};
    const left = new Promise<void>((r) => (gone = r));
    if (!got) {
      done.catch(() => {});
      play({
        kind: 'add',
        count: items.length,
        until: done,
        then: gone,
      });
    }
    // Already bought is still buying: the same moment as tapping "I'll get it"
    if (got) {
      done.catch(() => {});
      play({
        kind: 'buy',
        into: () => document.getElementById(BOUGHT_BAR),
        until: done,
      });
    }
    const now = await done;
    // The new cards settle in with a ring, so they're easy to find
    const fresh = now.items.filter((i) => !before.has(i.id));
    fresh.forEach((i) => mark(`added:${i.id}`));
    if (!got && fresh.length > 0)
      void left.then(() => setQueued(fresh.map((i) => i.id)));
  };
  return (
    <>
      <AddThings
        sheet={ADD_SHEETS[mode]}
        floating={floating}
        buttonless={buttonless}
        icon={icon}
        plus={plus}
        label={open}
        heading={heading}
        placeholder={placeholder}
        submitLabel={submit}
        notice={got ? <BoughtSeenBy list={list} /> : undefined}
        emptyLabel={got ? 'post as bought' : undefined}
        variant={mode === 'item' ? 'primary' : 'soft'}
        onAdd={post}
      />
      {setUp.shown && run && current && (
        <ItemSheet
          list={list}
          item={current}
          gone={setUp.gone}
          setUp
          steps={
            ids.length > 1
              ? {
                  at,
                  count: ids.length,
                  dir: run.dir,
                  go: (to) =>
                    setRun((r) => r && { ...r, at: to, dir: to > at ? 1 : -1 }),
                }
              : undefined
          }
          onClose={(then) => {
            setUp.closed();
            setRun(null);
            if (then === 'remove')
              remove.mutate(current.id, {
                onSuccess: () => {
                  sound.removed();
                  note('taken off the list');
                },
              });
          }}
        />
      )}
    </>
  );
};

/** The ways to fill a list, shown on an empty one */
const WAYS_IN: Array<{ icon: IconDefinition; text: string }> = [
  { icon: faPen, text: 'type a few things, one to a line' },
  { icon: faLink, text: 'paste a link from any shop' },
  { icon: faListUl, text: 'paste a whole list you already have' },
];

/**
 * A list with nothing on it yet, to its runners: what to do next, not a blank page. Friends
 * don't see it until there's something on it.
 */
const StartList: FC<{ justMade: boolean }> = ({ justMade }) => {
  // The one add sheet, kept up across the list filling in: what goes in this box opens it,
  // already holding what was pasted or typed
  const sheet = useSheetParam(ADD_SHEETS.item);
  return (
    <section className="flex flex-col gap-4 px-5 py-6 rounded-2xl bg-(--w-card) animate-pop">
      <div className="flex flex-col gap-1">
        {justMade && <Kicker>your list is made</Kicker>}
        <h2 className="text-3xl leading-tight text-balance">
          what are you wishing for?
        </h2>
      </div>
      <ul className="flex flex-col gap-2.5">
        {WAYS_IN.map(({ icon, text }) => (
          <li
            key={text}
            className="flex items-center gap-3 text-lg leading-snug"
          >
            <span className="flex items-center justify-center w-8 h-8 shrink-0 rounded-full bg-(--w-chip) text-sm text-(--w-soft)">
              <FontAwesomeIcon icon={icon} />
            </span>
            {text}
          </li>
        ))}
      </ul>
      <textarea
        rows={3}
        value=""
        aria-label={ADD_MODES.item.heading}
        placeholder={ADD_MODES.item.placeholder}
        onChange={(e) => {
          if (!e.target.value) return;
          seedAddThings(ADD_SHEETS.item, e.target.value);
          sheet.open();
        }}
        className="w-full px-4 py-3 rounded-2xl bg-(--w-plate) text-lg leading-snug outline-none resize-none placeholder:text-(--w-soft)/80 focus:ring-2 focus:ring-(--w-line)"
      />
      <Message>friends won't see it until there's something on it.</Message>
    </section>
  );
};

type Sort = 'added' | 'low' | 'high' | 'open';

const SORTS: Record<Sort, string> = {
  added: 'as added',
  low: 'price: low to high',
  high: 'price: high to low',
  open: 'not claimed first',
};

/** The number in a price as typed: "$1,299.99" → 1299.99, or null for none */
const priceOf = (price: string) => {
  const match = /\d+(\.\d+)?/.exec(price.replace(/,/g, ''));
  return match ? Number(match[0]) : null;
};

/**
 * Someone's got it: a claim is always bought, even one only seen as "taken", and so is
 * something posted as bought that wasn't on the list
 */
const isBought = (item: Item) => !!item.claim;

/**
 * Items in the order picked, with what's been bought always sunk to the bottom; ones
 * with no price go last; ties stay as added
 */
const sorted = (items: Array<Item>, sort: Sort) =>
  [...items].sort((a, b) => {
    const done = Number(isBought(a)) - Number(isBought(b));
    if (done) return done;
    if (sort === 'low' || sort === 'high') {
      const pa = priceOf(a.price);
      const pb = priceOf(b.price);
      if (pa !== pb) {
        if (pa === null) return 1;
        if (pb === null) return -1;
        return sort === 'low' ? pa - pb : pb - pa;
      }
    }
    if (sort === 'open') {
      const diff = Number(!!a.claim) - Number(!!b.claim);
      if (diff) return diff;
    }
    return a.id - b.id;
  });

/** A must have still to get: once it's bought it drops down with the rest */
const stillMust = (item: Item) => item.starred && !isBought(item);

/** Must haves first, always; the order picked within each */
const mustHavesFirst = (items: Array<Item>, sort: Sort) => [
  ...sorted(items.filter(stillMust), sort),
  ...sorted(
    items.filter((i) => !stillMust(i)),
    sort,
  ),
];

/** How long until the list's day; tap it to see the day itself */
const Countdown: FC<{
  date: string;
  ended: boolean;
  /** "45d" instead of "45 days to go", for the bar over a scrolled page */
  short?: boolean;
}> = ({ date, ended, short }) => {
  const [showDay, setShowDay] = useState(false);
  const left = countdown(date);
  // An ended list says so in its own banner
  if (!left || ended) return null;
  // A small pill beside who it's for, so it wraps whole under a long name
  return (
    <button
      type="button"
      onClick={() => setShowDay((s) => !s)}
      aria-label={`${left}, ${occasionDay(date)}`}
      className="wish-press inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-(--w-chip)/60 text-sm leading-none text-(--w-deep) whitespace-nowrap cursor-pointer hover:bg-(--w-chip)"
    >
      <FontAwesomeIcon
        icon={faCalendarDay}
        className="text-[0.8em] text-(--w-soft)"
      />
      <span key={String(showDay)} className="wish-swap inline-block">
        {showDay ? occasionDay(date) : short ? countdownShort(date) : left}
      </span>
    </button>
  );
};

/**
 * How much of the list has been bought, as a bar. It fills from empty as the page opens,
 * and, after a purchase, as the moment hands back to the page, with a small swell.
 */
const BoughtBar: FC<{ items: Array<Item> }> = ({ items }) => {
  const things = items.filter((i) => !i.extra);
  const bought = useSettled(things.filter(isBought).length);
  const [filled, setFilled] = useState(false);
  const track = useRef<HTMLDivElement>(null);
  const last = useRef(bought);
  useEffect(() => {
    const raf = requestAnimationFrame(() => setFilled(true));
    return () => cancelAnimationFrame(raf);
  }, []);
  useEffect(() => {
    if (bought > last.current && !calm())
      track.current?.animate(
        [{ scale: '1 1' }, { scale: '1 1.6' }, { scale: '1 1' }],
        { duration: 520, delay: 380, easing: 'ease-out' },
      );
    last.current = bought;
  }, [bought]);
  if (things.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <div
        role="progressbar"
        aria-label="bought"
        aria-valuemin={0}
        aria-valuemax={things.length}
        aria-valuenow={bought}
        id={BOUGHT_BAR}
        ref={track}
        className="h-2.5 rounded-full bg-(--w-card) overflow-hidden"
      >
        <div
          className="h-full rounded-full bg-(--w-ink) transition-[width] duration-700 ease-[cubic-bezier(0.3,0.7,0.2,1)]"
          style={{
            width: filled ? `${(bought / things.length) * 100}%` : '0%',
          }}
        />
      </div>
      <p key={bought} className="wish-swap text-sm text-(--w-soft)">
        {bought === things.length
          ? 'everything’s bought'
          : `${bought} of ${things.length} bought`}
      </p>
    </div>
  );
};

/**
 * A small menu for the order things show in: a pill showing the order it's in, opening
 * the app's own list of orders (not the phone's picker) under it, at the right edge
 */
const SortMenu: FC<{
  sort: Sort;
  onChange: (sort: Sort) => void;
  canSeeClaims: boolean;
}> = ({ sort, onChange, canSeeClaims }) => {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  // Only someone who sees claims can sort by them
  const sorts = (Object.keys(SORTS) as Array<Sort>).filter(
    (s) => s !== 'open' || canSeeClaims,
  );

  // Open: the picked order takes focus; a tap outside or Escape puts it away
  useEffect(() => {
    if (!open) return;
    menu.current
      ?.querySelector<HTMLElement>('[aria-checked="true"]')
      ?.focus({ preventScroll: true });
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  // Up and down move between the orders, round and round
  const step = (e: ReactKeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [
      ...(menu.current?.querySelectorAll<HTMLElement>(
        '[role="menuitemradio"]',
      ) ?? []),
    ];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const to =
      (at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[to]?.focus();
  };

  return (
    <div ref={box} className="relative shrink-0">
      {/* A pill the stores chip's size, its icon inside */}
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`sort: ${SORTS[sort]}`}
        onClick={() => setOpen(!open)}
        className={cn(
          'wish-press flex items-center gap-1.5 pl-3 pr-2.5 py-1.5 rounded-full text-sm leading-none text-(--w-ink) cursor-pointer transition-colors',
          open ? 'bg-(--w-banner)' : 'bg-(--w-card) hover:bg-(--w-banner)',
        )}
      >
        <FontAwesomeIcon
          icon={faArrowDownWideShort}
          className="text-xs text-(--w-soft)"
        />
        {SORTS[sort]}
        <FontAwesomeIcon
          icon={faChevronDown}
          className={cn(
            'text-[0.6rem] text-(--w-soft) transition-transform duration-200',
            open && 'rotate-180',
          )}
        />
      </button>
      {open && (
        <div
          ref={menu}
          role="menu"
          aria-label="sort"
          onKeyDown={step}
          className="wish-drop absolute right-0 top-full mt-2 z-30 flex flex-col min-w-52 p-1.5 rounded-2xl bg-(--w-card) shadow-lg"
        >
          {sorts.map((s) => (
            <button
              key={s}
              type="button"
              role="menuitemradio"
              aria-checked={s === sort}
              onClick={() => {
                onChange(s);
                setOpen(false);
                button.current?.focus();
              }}
              className={cn(
                'flex items-center justify-between gap-4 px-3 py-2.5 rounded-xl text-left whitespace-nowrap cursor-pointer outline-none hover:bg-(--w-banner) focus-visible:bg-(--w-banner)',
                s === sort && 'text-(--w-deep)',
              )}
            >
              {SORTS[s]}
              {s === sort && (
                <FontAwesomeIcon icon={faCheck} className="text-xs" />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/** Whether a list's things come from more than one shop, worth sorting out by store */
const severalStores = (items: Array<Item>) => byStore(items).length > 1;

/** The shops things are from, as pills to see just one shop's things */
const StoreFilter: FC<{
  items: Array<Item>;
  store: string | null;
  onChange: (store: string | null) => void;
}> = ({ items, store, onChange }) => {
  const groups = byStore(items);
  return (
    <div
      role="group"
      aria-label="stores"
      className="wish-swap flex flex-wrap gap-2"
    >
      <Chip
        on={store === null}
        className="py-1.5 px-3 text-sm"
        onClick={() => onChange(null)}
      >
        all stores
      </Chip>
      {groups.map(({ store: s, items: things }) => (
        <Chip
          key={s.key}
          on={store === s.key}
          aria-pressed={store === s.key}
          className="py-1.5 px-3 text-sm"
          onClick={() => onChange(store === s.key ? null : s.key)}
        >
          <StoreLogo store={s} />
          {s.name}
          <span className="opacity-70">{things.length}</span>
        </Chip>
      ))}
    </div>
  );
};

/**
 * Its runners' open questions, a round button in the top bar beside sharing and settings,
 * with how many on a badge. A giver asking is someone waiting, so then it's petal.
 */
const QuestionsButton: FC<{
  count: number;
  fromGivers: number;
  onClick: () => void;
}> = ({ count, fromGivers, onClick }) => {
  const label =
    fromGivers > 0
      ? `${count} to answer, ${fromGivers} from givers`
      : `${count} ${count === 1 ? 'question' : 'questions'} to help givers`;
  const loud = fromGivers > 0;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        'wish-press wish-in relative grid place-items-center shrink-0 size-9 rounded-full cursor-pointer text-sm',
        loud
          ? 'bg-(--w-rose) text-(--w-cream)'
          : 'bg-(--w-card) text-(--w-ink) hover:bg-(--w-banner)',
      )}
    >
      <FontAwesomeIcon icon={faCommentDots} />
      <span
        key={count}
        className="wish-swap absolute -top-1 -right-1 grid place-items-center min-w-[1.15rem] h-[1.15rem] px-1 rounded-full bg-(--w-ink) text-(--w-cream) text-[0.7rem] leading-none tabular-nums"
      >
        {count}
      </span>
    </button>
  );
};

/** Over how much scrolling the top bar fills in, as the list's name nears it, in px */
const BAR_FADE = 120;

const ListView: FC<{ list: WishList; justMade: boolean }> = ({
  list,
  justMade,
}) => {
  const isAdmin = list.role === 'admin';
  const [sort, setSort] = useState<Sort>('added');
  // Stores, switched on: things grouped under their shops, with pills to pick one
  const canGroup = severalStores(list.items);
  const [storesOn, setStoresOn] = useState(false);
  const grouped = storesOn && canGroup;
  const [picked, setStore] = useState<string | null>(null);
  // A shop whose things have all gone stops being picked
  const store =
    grouped &&
    picked !== null &&
    list.items.some((i) => storeOf(i.url).key === picked)
      ? picked
      : null;
  // What you're getting, picked as a filter: just those, till there are none
  const mine = list.items.filter((i) => i.claim?.mine);
  const [mineOn, setMineOn] = useState(false);
  const onlyMine = mineOn && mine.length > 0;
  const shown = list.items.filter(
    (i) =>
      (store === null || storeOf(i.url).key === store) &&
      (!onlyMine || i.claim?.mine),
  );
  const own = shown.filter((i) => !i.suggestedBy);
  const musts = sorted(own.filter(stillMust), sort);
  const rest = sorted(
    own.filter((i) => !stillMust(i)),
    sort,
  );
  const ideas = mustHavesFirst(
    shown.filter((i) => i.suggestedBy && !i.extra),
    sort,
  );
  const extras = shown.filter((i) => i.extra);
  const canSort = list.items.filter((i) => !i.suggestedBy).length > 2;
  // Nothing of its own on it yet: its runners get a nudge to fill it in place of the list
  const empty = isAdmin && !list.items.some((i) => !i.suggestedBy && !i.extra);
  // Givers can't add or claim once it's over; its runners still can
  const open = isAdmin || !list.ended;
  // Held while a purchase's moment is up, so it ticks over as the page comes back
  const mineCount = useSettled(mine.length);
  // Only for whoever sees what's taken: a surprise stays one
  const seesBought = !isAdmin || list.youSee !== 'nothing';
  const them = recipient(list);
  const myId = useAuth().user?.id;
  const facts = listFacts(list);
  // On a list for someone, who runs it besides you and who it's for
  const withYou = list.admins.filter(
    (a) => a.id !== myId && a.id !== list.forUser?.id,
  );

  const byline =
    isAdmin && list.kind === 'someone'
      ? `for ${list.forUser?.id === myId ? 'you' : list.forName}${withYou.length > 0 ? `, with ${names(withYou)}` : ''}`
      : isAdmin
        ? listOwners(list).length > 1
          ? `${list.kind === 'us' ? 'yours with' : 'run by you &'} ${names(listOwners(list).filter((a) => a.id !== myId))}`
          : 'your list'
        : list.kind === 'someone'
          ? `for ${list.forName}, from ${names(list.admins.filter((a) => a.id !== list.forUser?.id))}`
          : `${them}'s list`;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const scrolledPast = useScrolledPast(titleRef);
  const headerRef = useRef<HTMLElement>(null);
  // Its own picture, or the drawn background its words pick
  const cover = coverFor(list);
  // The list's name overlaps the bottom of its cover a little
  const [scene, setScene] = useState<number | null>(null);
  const [coverPad, setCoverPad] = useState<number | null>(null);
  const hasCover = cover !== null;
  useLayoutEffect(() => {
    const header = headerRef.current;
    if (!hasCover || scene === null || !header) return;
    const place = () =>
      setCoverPad(
        Math.max(
          8,
          scene - (header.getBoundingClientRect().top + window.scrollY),
        ),
      );
    place();
    window.addEventListener('resize', place);
    // The header starts under the top bar, which on a fresh load is still settling to its
    // height when this first measures: measured then, the name sat too high on the
    // cover, above its fade. Measure again whenever the bar changes height.
    const bar = document.getElementById(HEADER_ACTIONS)?.closest('.wish-bar');
    const watch = new ResizeObserver(place);
    if (bar) watch.observe(bar);
    return () => {
      window.removeEventListener('resize', place);
      watch.disconnect();
    };
  }, [hasCover, scene]);
  // Over a cover, the top bar fills in with the page's color as the list's name rises
  // toward it, and empties as it comes back down: as much as it's scrolled, not all at once
  const [underBar, setUnderBar] = useState(false);
  useEffect(() => {
    if (!hasCover) return;
    const root = document.documentElement;
    const update = () => {
      const title = titleRef.current;
      const bar = document.getElementById(HEADER_ACTIONS)?.closest('header');
      if (!title || !bar) return;
      const barBottom = bar.getBoundingClientRect().bottom;
      const gap = title.getBoundingClientRect().top - barBottom;
      // A cover that stays put: the bar stays see-through till the name reaches it, then
      // fills in with the name that slides down under it (StuckTitle), covering the rest
      const fill = FIXED_COVER
        ? gap < 0
          ? 1
          : 0
        : Math.min(1, Math.max(0, 1 - gap / BAR_FADE));
      root.style.setProperty(BAR_FILL, fill.toFixed(3));
      setUnderBar(fill >= 1);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      root.style.removeProperty(BAR_FILL);
    };
  }, [hasCover]);
  // Its runners' open questions (a sweater's size), gone through one at a time
  const questionsOpen = openCount(askable(list));
  // How many of those a giver asked, waiting on an answer
  const fromGivers = askedCount(askable(list));
  const answering = useSheetParam('questions');

  return (
    // Fades in as the loader gives way
    <div
      className={cn(
        'wish-page flex flex-col gap-5 w-full pb-12',
        isAdmin && 'pb-28',
      )}
    >
      <StuckTitle list={list} byline={byline} shown={scrolledPast} />
      {isAdmin && (
        <HeaderActions>
          {questionsOpen > 0 && (
            <QuestionsButton
              count={questionsOpen}
              fromGivers={fromGivers}
              onClick={() => answering.open()}
            />
          )}
          <ListTools list={list} />
        </HeaderActions>
      )}
      {/* A giver's bell: what they hear about the list. Its runners pick theirs in
        its settings. */}
      {!isAdmin && (
        <HeaderActions>
          <BellButton list={list} />
        </HeaderActions>
      )}
      {cover && <ListCover {...cover} past={underBar} onTitleLine={setScene} />}
      {/* Over a cover, the name sits low, where the picture has faded into the page */}
      <header
        ref={headerRef}
        className={cn(
          'flex flex-col gap-2 pt-2',
          cover && coverPad === null && 'pt-[10rem] sm:pt-[12.5rem]',
        )}
        style={
          cover && coverPad !== null ? { paddingTop: coverPad } : undefined
        }
      >
        <h1
          ref={titleRef}
          className="text-[2.6rem] leading-[1.02] tracking-[-0.01em] text-(--w-deep) text-balance break-words"
        >
          <Title list={list} />
          <TitleBell list={list} />
        </h1>
        {/* Who it's for (not who made it) and how long's left, in one row */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-(--w-deep)">
          <p className="flex items-center gap-2 min-w-0">
            <Avatars users={listFaces(list)} />
            {byline}
          </p>
          <Countdown date={list.date} ended={list.ended} />
        </div>
        {facts && (
          <p className="text-sm italic leading-snug text-(--w-soft)">{facts}</p>
        )}
        {list.description && (
          <p className="pt-1 text-lg leading-relaxed whitespace-pre-line break-words">
            <LinkedText text={list.description} />
          </p>
        )}
      </header>

      {seesBought && <BoughtBar items={list.items} />}

      {answering.shown && (
        <AnswerQuestions
          list={list}
          gone={answering.gone}
          onClose={answering.closed}
        />
      )}

      {/* Adding things is what its runners come back for: it floats in the corner, in
          thumb's reach */}
      {/* One for the whole page, so its sheet stays up as the first things land and the
          empty page's nudge gives way to the list; the nudge has the way in till then */}
      {isAdmin && (
        <AddItem list={list} mode="item" floating buttonless={empty} />
      )}

      {list.ended && (
        <p className="px-4 py-3 rounded-2xl bg-(--w-banner) leading-snug">
          {isAdmin
            ? 'this list has ended. change its date in settings to reopen it.'
            : 'this list has ended.'}
        </p>
      )}
      {empty ? (
        <StartList justMade={justMade} />
      ) : (
        <section className="flex flex-col gap-3 pt-3">
          {/* Its heading, the order it's in at the far side */}
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <SectionHead count={own.length}>
                {isAdmin ? 'on the list' : `${them} would love`}
              </SectionHead>
            </div>
            {canSort && (
              <SortMenu
                sort={sort}
                onChange={setSort}
                canSeeClaims={list.canClaim}
              />
            )}
          </div>
          {/* The other ways to look through it get their own row, so a long name has room */}
          {(canGroup || mineCount > 0) && (
            <div className="flex flex-wrap items-center gap-2 -mt-1">
              {mineCount > 0 && (
                <Chip
                  on={onlyMine}
                  aria-pressed={onlyMine}
                  icon={faCheck}
                  title="show just what you're getting"
                  className="py-1.5 px-3 text-sm"
                  onClick={() => setMineOn(!onlyMine)}
                >
                  you got {mineCount}
                </Chip>
              )}
              {canGroup && (
                <Chip
                  on={grouped}
                  aria-pressed={grouped}
                  icon={faStore}
                  title="group things by the store they're from"
                  className="py-1.5 px-3 text-sm"
                  onClick={() => {
                    setStoresOn(!grouped);
                    setStore(null);
                  }}
                >
                  stores
                </Chip>
              )}
            </div>
          )}
          {grouped && (
            <StoreFilter items={list.items} store={store} onChange={setStore} />
          )}
          {own.length === 0 && (
            <Message>
              {store !== null || onlyMine
                ? 'none of those on the list itself.'
                : isAdmin
                  ? 'nothing yet.'
                  : 'nothing on it yet.'}
            </Message>
          )}
          {/* Stores on: each shop's things together, must haves first in each */}
          {grouped &&
            byStore(own).map(({ store: s, items }) => (
              <div key={s.key} className="flex flex-col gap-1 pt-2">
                <h3 className="flex items-center gap-2 text-lg">
                  <StoreLogo store={s} size="md" />
                  {s.name}
                  <span className="text-sm text-(--w-soft)">
                    {items.length}
                  </span>
                </h3>
                <Masonry label={s.name}>
                  {mustHavesFirst(items, sort).map((item) => (
                    <ItemCard key={item.id} list={list} item={item} />
                  ))}
                </Masonry>
              </div>
            ))}
          {/* Must haves on top, then everything else, each in the order picked */}
          {!grouped && musts.length > 0 && (
            <Masonry label="must haves">
              {musts.map((item) => (
                <ItemCard key={item.id} list={list} item={item} />
              ))}
            </Masonry>
          )}
          {!grouped && musts.length > 0 && rest.length > 0 && (
            <Kicker className="pt-2">everything else</Kicker>
          )}
          {!grouped && rest.length > 0 && (
            <Masonry>
              {rest.map((item) => (
                <ItemCard key={item.id} list={list} item={item} />
              ))}
            </Masonry>
          )}
        </section>
      )}

      {/* Things givers already bought that weren't on the list, posted so nobody doubles
          up: for the other givers, and the admins only when nothing's a surprise. Ideas
          friends suggested before this was only for bought things still show, so they
          can be taken on or cleared. */}
      {((!isAdmin && open) || ideas.length > 0 || extras.length > 0) && (
        <section className="flex flex-col gap-3 pt-4">
          {(!isAdmin || extras.length > 0) && (
            <>
              <SectionHead>not on the list</SectionHead>
              <Message>
                {isAdmin
                  ? "friends got these, and they weren't on the list."
                  : "got something that isn't on the list? post it here so nobody else gets it too."}
              </Message>
              {!isAdmin && <BoughtSeenBy list={list} />}
              {extras.length > 0 && (
                <Masonry label="not on the list">
                  {extras.map((item) => (
                    <ItemCard key={item.id} list={list} item={item} />
                  ))}
                </Masonry>
              )}
              {!isAdmin && open && <AddItem list={list} mode="gift" />}
            </>
          )}
          {ideas.length > 0 && (
            <>
              <SectionHead>ideas from friends</SectionHead>
              {isAdmin && (
                <Message>
                  add one to the list to make it yours, or leave it for friends
                  to claim.
                </Message>
              )}
              <Masonry>
                {ideas.map((item) => (
                  <ItemCard key={item.id} list={list} item={item} />
                ))}
              </Masonry>
            </>
          )}
        </section>
      )}
    </div>
  );
};

const ListPage = () => {
  const { id } = route.useParams();
  const { made } = route.useSearch();
  const list = useList(id);

  if (list.isPending) return <Loading />;
  if (list.isError)
    return (
      <div className="flex flex-col items-center gap-4 pt-10 text-center">
        <p className="text-3xl">
          {isNotFound(list.error)
            ? "can't find that list"
            : 'something went wrong'}
        </p>
        <Message>
          {isNotFound(list.error)
            ? "it was deleted, or it isn't shared with you."
            : list.error.message}
        </Message>
        <Link to="/wish" className="underline decoration-dotted">
          back to your lists
        </Link>
      </div>
    );
  return <ListView list={list.data} justMade={!!made} />;
};

export default ListPage;
