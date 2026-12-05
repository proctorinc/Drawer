import { Children, useEffect, useState } from 'react';
import { Link, getRouteApi } from '@tanstack/react-router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowDownWideShort,
  faArrowUpRightFromSquare,
  faBagShopping,
  faCheck,
  faGear,
  faLightbulb,
  faPen,
  faPlus,
  faShareNodes,
  faStar,
  faTrash,
} from '@fortawesome/free-solid-svg-icons';
import {
  isForbidden,
  isNotFound,
  useAddItems,
  useEditItem,
  useGotIt,
  useList,
  useRemoveItem,
} from './api';
import {
  AddThings,
  SEARCH_BACKING,
  SEARCH_PICTURE,
  isSearchPicture,
} from './AddThings';
import { ItemFields } from './ItemFields';
import { MARK } from './brand';
import {
  Avatar,
  Avatars,
  Button,
  Drawer,
  HeaderActions,
  IconButton,
  ItemImage,
  Kicker,
  Loading,
  Message,
  SectionHead,
  firstName,
  listFaces,
  names,
  useConfirm,
} from './ui';
import { occasionDate, youAll } from './words';
import type { Item, ItemInput, WishList } from './types';
import type { FC, ReactNode } from 'react';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import useAuth from '@/auth/hooks/useAuth';
import { cn } from '@/utils';

const route = getRouteApi('/wish/$id');

/** Who the list's gifts are for, as a giver would say it */
const recipient = (list: WishList) =>
  list.kind === 'someone'
    ? list.forName
    : list.kind === 'us'
      ? names(list.admins)
      : list.admins[0]
        ? firstName(list.admins[0])
        : 'them';

/**
 * Who a list's claims are kept from, as far as its adminsSee says. On a list for someone
 * that's the friends its maker runs it with: the maker always sees everything.
 */
const keptFrom = (list: WishList) =>
  list.kind === 'someone'
    ? list.admins.filter((a) => a.id !== list.createdBy)
    : list.admins;

/** Whether everyone running the list sees who's getting what */
const allSee = (list: WishList) =>
  list.adminsSee === 'everything' || keptFrom(list).length === 0;

/** The site's address for the list, to send to people */
const shareURL = (id: string) => `${window.location.origin}/wish/${id}`;

/** "Robin's birthday" with its last word in italics, the way the list's name is set */
const Title: FC<{ title: string }> = ({ title }) => {
  const words = title.trim().split(/\s+/);
  if (words.length < 2) return <>{title}</>;
  return (
    <>
      {words.slice(0, -1).join(' ')} <i>{words[words.length - 1]}</i>
    </>
  );
};

/** The list's link, to send around: the phone's share sheet, or copied */
const useShareList = (list: WishList) => {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = shareURL(list.id);
    // Not every browser has a share sheet, whatever the types say
    if ('share' in navigator) {
      try {
        await navigator.share({ title: list.title, url });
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

/** Sharing and settings, small in the top bar: the runners' tools */
const ListTools: FC<{ list: WishList }> = ({ list }) => {
  const { share, copied } = useShareList(list);
  return (
    <>
      <IconButton
        icon={copied ? faCheck : faShareNodes}
        label={copied ? 'link copied' : 'share the link'}
        onClick={() => void share()}
      />
      <Link
        to="/wish/$id/settings"
        params={{ id: list.id }}
        aria-label="list settings"
        title="list settings"
        className="grid place-items-center size-9 rounded-full bg-(--w-card) text-sm hover:bg-(--w-banner) transition-colors"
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
  const others = keptFrom(list);
  if (list.role === 'admin') {
    const you = list.kind === 'someone' ? 'you' : youAll(list.admins.length);
    const seenBy =
      list.visibility === 'chosen'
        ? `just ${names(list.viewers)} can see it`
        : list.visibility === 'friends'
          ? 'your friends can see it'
          : 'anyone with the link can see it';
    const claims =
      list.youSee === 'nothing'
        ? "it's a surprise"
        : list.youSee === 'taken'
          ? `${you}'ll see what's taken, not by whom`
          : `${you} see who's getting what`;
    // The maker of a list for someone, told what the friends running it see
    const theirs =
      list.kind === 'someone' && list.youSee === 'everything' && !allSee(list)
        ? list.adminsSee === 'nothing'
          ? ` · ${names(others)} won't`
          : ` · ${names(others)} just see what's taken`
        : '';
    return `${seenBy} · ${claims}${theirs}`;
  }
  if (list.ended) return '';
  if (list.kind === 'someone') {
    const sees = `${names(list.admins.filter((a) => !others.includes(a)))} can see who's getting what`;
    if (allSee(list)) return `${names(list.admins)} can see who's getting what`;
    return list.adminsSee === 'nothing'
      ? `${sees}, not ${names(others)}`
      : `${sees}; ${names(others)} just what's taken`;
  }
  const them = recipient(list);
  return list.adminsSee === 'nothing'
    ? `${them} won't see who's getting what`
    : list.adminsSee === 'taken'
      ? `${them} can see what's taken, not by whom`
      : `${them} can see who's getting what`;
};

/** Who's getting a thing, and your part in it */
const ClaimArea: FC<{ list: WishList; item: Item }> = ({ list, item }) => {
  const gotIt = useGotIt(list.id);
  // Something that isn't yours just doesn't take: no scolding about it, and the
  // button stops taking taps
  const failed = gotIt.error;
  const error = failed && !isForbidden(failed) ? failed : null;
  const busy = gotIt.isPending || (!!failed && isForbidden(failed));

  let body: ReactNode = null;
  if (item.extra && item.claim?.by) {
    // A gift someone got off the list: just who got it
    body = (
      <span className="flex items-center gap-1.5 text-sm text-(--w-soft)">
        <Avatar user={item.claim.by} size="xs" />
        {item.claim.mine
          ? 'you got this'
          : `${firstName(item.claim.by)} got this`}
      </span>
    );
  } else if (item.claim?.by) {
    body = (
      <span className="flex items-center gap-1.5 text-sm text-(--w-soft)">
        <Avatar user={item.claim.by} size="xs" />
        {firstName(item.claim.by)} got it
        <FontAwesomeIcon icon={faCheck} className="text-xs" />
      </span>
    );
  } else if (item.claim) {
    // An admin who only sees that it's taken
    body = (
      <span className="self-start px-2.5 py-1 rounded-full bg-(--w-chip) text-sm italic text-(--w-soft)">
        taken
      </span>
    );
  }
  // Yours, or open to get: one button that flips between "I'll get it" and "bought"
  const yours = !!item.claim?.mine && !item.extra;
  const open = !item.claim && list.canClaim && !list.ended;
  const pressable = yours || open;
  if (pressable) {
    const got = yours;
    body = (
      <Button
        size="sm"
        variant={got ? 'soft' : 'primary'}
        icon={got ? faCheck : undefined}
        // Got, it's a quiet tinted pill, still plainly a button to undo it
        className={cn('w-full', got && 'bg-(--w-plate) hover:bg-(--w-chip)')}
        disabled={busy}
        busy={gotIt.isPending}
        aria-pressed={got}
        title={got ? 'tap to undo' : undefined}
        onClick={() => gotIt.mutate({ itemId: item.id, got: !got })}
      >
        {got ? 'bought' : "I'll get it"}
      </Button>
    );
  }
  if (!body && !error) return null;
  return (
    // The button sits above the card's own tap, so claiming doesn't open the link or
    // the drawer
    <div
      className={cn(
        'flex flex-col gap-1.5 pt-2',
        pressable && 'relative z-[2]',
      )}
    >
      {body}
      {error && <Message error>{error.message}</Message>}
    </div>
  );
};

/** "amazon.com", for a link's text */
const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'link';
  }
};

/**
 * A thing opened up, in a drawer over the list: its fields to change, with saving and
 * taking it off at the bottom. The cards are too narrow to edit in.
 */
const ItemDrawer: FC<{
  list: WishList;
  item: Item;
  onClose: () => void;
}> = ({ list, item, onClose }) => {
  const edit = useEditItem(list.id);
  const remove = useRemoveItem(list.id);
  const confirm = useConfirm();
  const [draft, setDraft] = useState<ItemInput>({
    name: item.name,
    url: item.url,
    image: item.image,
    price: item.price,
    note: item.note,
    starred: item.starred,
  });
  const valid = !!draft.name.trim();
  const save = () =>
    edit.mutate({ itemId: item.id, item: draft }, { onSuccess: onClose });
  const takeOff = async () => {
    const ok = await confirm({
      title: `take “${item.name}” off?`,
      confirmLabel: 'take it off',
      cancelLabel: 'keep it',
    });
    if (ok) remove.mutate(item.id, { onSuccess: onClose });
  };
  const busy = edit.isPending || remove.isPending;

  return (
    <Drawer
      title="change it"
      onClose={onClose}
      footer={
        <>
          <Button
            variant="soft"
            icon={faTrash}
            className="flex-1"
            disabled={busy}
            busy={remove.isPending}
            onClick={() => void takeOff()}
          >
            take it off
          </Button>
          <Button
            className="flex-1"
            disabled={!valid || busy}
            busy={edit.isPending}
            onClick={save}
          >
            {edit.isPending ? 'saving…' : 'save'}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && !busy) save();
        }}
      >
        <ItemFields item={draft} onChange={setDraft} open />
        {edit.isError && <Message error>{edit.error.message}</Message>}
        {remove.isError && <Message error>{remove.error.message}</Message>}
      </form>
    </Drawer>
  );
};

const ItemCard: FC<{ list: WishList; item: Item }> = ({ list, item }) => {
  const [editing, setEditing] = useState(false);
  const [noPicture, setNoPicture] = useState(false);
  // Someone else has it: it fades back so the open ones stand out
  const othersHaveIt =
    !!item.claim && !item.claim.mine && list.role === 'giver';
  const struck = isBought(item);
  // A searched-for picture shows the kind of thing, not the thing: it's faded into a
  // tinted plate. With no picture at all, the plate holds a faint flower instead.
  const guessed = !!item.image && !noPicture && isSearchPicture(item.image);
  const hasPicture = !!item.image && !noPicture && !guessed;

  // Every card has a picture up top and its name underneath; a thing without a
  // picture of its own gets the plate where its picture would be
  const plate = hasPicture ? (
    <ItemImage src={item.image} onMissing={() => setNoPicture(true)} />
  ) : (
    <div
      className={cn(
        'relative grid place-items-center overflow-hidden aspect-[4/3] rounded-2xl bg-(--w-plate)',
        guessed && SEARCH_BACKING,
      )}
    >
      {guessed ? (
        <>
          <img
            src={item.image}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setNoPicture(true)}
            className={cn(
              'absolute inset-0 size-full object-cover',
              SEARCH_PICTURE,
            )}
          />
          {/* Says outright it's a stand-in, not the very thing */}
          <span className="absolute left-2 bottom-2 px-2 py-0.5 rounded-full bg-(--w-card) text-xs italic text-(--w-soft)">
            something like this
          </span>
        </>
      ) : (
        <img src={MARK} alt="" className="size-10 opacity-30" />
      )}
    </div>
  );

  return (
    // Bought, it's done: the whole card fades back
    <div className={cn('relative transition-opacity', struck && 'opacity-55')}>
      {item.starred && (
        <span className="absolute -top-2.5 left-3 z-10 flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-(--w-gold) text-xs italic">
          <FontAwesomeIcon icon={faStar} className="text-[0.6rem]" />
          must have
        </span>
      )}
      {/* A pencil on the corner says the card opens up to change; it's the whole card
          that takes the tap */}
      {item.canEdit && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-2 -right-1.5 z-10 grid place-items-center size-7 rounded-full bg-(--w-banner) text-[0.65rem] shadow-[0_0_0_2px_var(--w-page)]"
        >
          <FontAwesomeIcon icon={faPen} />
        </span>
      )}
      <div
        className={cn(
          'relative flex flex-col p-[7px] rounded-[1.4rem] bg-(--w-card) transition-[opacity,background-color]',
          othersHaveIt && !struck && 'opacity-60',
          (item.canEdit || item.url) && 'hover:bg-(--w-banner)',
        )}
      >
        {/* The whole card is one pressable, laid over it: for the list's runners it opens
            the thing to change, for everyone else it goes to its link. Only the claim
            button sits above it. */}
        {item.canEdit ? (
          <button
            type="button"
            aria-label={`change “${item.name}”`}
            className="absolute inset-0 z-[1] rounded-[1.4rem] cursor-pointer"
            onClick={() => setEditing(true)}
          />
        ) : (
          item.url && (
            <a
              href={item.url}
              target="_blank"
              rel="noreferrer noopener"
              aria-label={`${item.name} on ${hostOf(item.url)}`}
              className="absolute inset-0 z-[1] rounded-[1.4rem]"
            />
          )
        )}
        {plate}
        <div className="flex flex-col gap-1 px-1.5 pt-2.5 pb-1">
          <p
            title={item.name}
            className={cn(
              'leading-snug break-words line-clamp-3',
              struck && 'line-through',
            )}
          >
            {item.name}
          </p>
          {(item.price || item.url) && (
            <p className="flex items-center gap-2 min-w-0 text-sm">
              {item.price && <span className="shrink-0">{item.price}</span>}
              {item.url && (
                <span className="flex items-center gap-1 min-w-0 text-(--w-soft) underline decoration-dotted">
                  <span className="truncate">{hostOf(item.url)}</span>
                  <FontAwesomeIcon
                    icon={faArrowUpRightFromSquare}
                    className="shrink-0 text-[0.6rem]"
                  />
                </span>
              )}
            </p>
          )}
          {item.note && (
            <p className="text-sm leading-snug italic text-(--w-soft) break-words">
              “{item.note}”
            </p>
          )}
          {item.suggestedBy && !item.extra && (
            <p className="flex items-center gap-1.5 text-xs italic text-(--w-soft)">
              <FontAwesomeIcon icon={faLightbulb} />
              {firstName(item.suggestedBy)}'s idea
            </p>
          )}
          <ClaimArea list={list} item={item} />
        </div>
      </div>
      {editing && (
        <ItemDrawer list={list} item={item} onClose={() => setEditing(false)} />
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
  const cards = Children.toArray(children);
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

type AddMode = 'item' | 'idea' | 'extra';

const ADD_MODES: Record<
  AddMode,
  {
    icon: IconDefinition;
    open: string;
    heading: string;
    placeholder: string;
    submit: (n: number) => string;
  }
> = {
  item: {
    icon: faPlus,
    open: 'add things',
    heading: 'add things',
    placeholder: 'type or paste a list',
    submit: (n) => (n === 1 ? 'add it' : `add ${n} things`),
  },
  idea: {
    icon: faLightbulb,
    open: 'suggest something',
    heading: 'suggest something',
    placeholder: 'an idea or a link',
    submit: (n) => (n === 1 ? 'suggest it' : `suggest ${n} things`),
  },
  extra: {
    icon: faBagShopping,
    open: 'I got something else',
    heading: 'what did you get?',
    placeholder: 'what you got',
    submit: (n) => (n === 1 ? 'post it' : `post ${n} things`),
  },
};

/**
 * Things to put on the list (an admin's), ideas for it, or gifts a giver got that weren't
 * on it, posted so nobody else gets them too. Opens a sheet you can paste a whole list into.
 */
const AddItem: FC<{ list: WishList; mode: AddMode }> = ({ list, mode }) => {
  const add = useAddItems(list.id);
  const { icon, open, heading, placeholder, submit } = ADD_MODES[mode];
  return (
    <AddThings
      icon={icon}
      label={open}
      heading={heading}
      placeholder={placeholder}
      submitLabel={submit}
      variant={mode === 'item' ? 'primary' : 'soft'}
      onAdd={(items) =>
        add.mutateAsync(items.map((i) => ({ ...i, extra: mode === 'extra' })))
      }
    />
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
 * Someone's got it: a claim is always bought, even one only seen as "taken" (a giver's
 * own extra being "bought" is just them bringing it)
 */
const isBought = (item: Item) => !!item.claim && !item.extra;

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

/** A small menu for the order things show in */
const SortMenu: FC<{
  sort: Sort;
  onChange: (sort: Sort) => void;
  canSeeClaims: boolean;
}> = ({ sort, onChange, canSeeClaims }) => (
  <label className="flex items-center gap-1.5 text-sm text-(--w-soft)">
    <FontAwesomeIcon icon={faArrowDownWideShort} className="text-xs" />
    <span className="sr-only">sort</span>
    <select
      value={sort}
      onChange={(e) => onChange(e.target.value as Sort)}
      className="py-1.5 pl-3 pr-2 rounded-full bg-(--w-card) text-(--w-ink) cursor-pointer outline-none"
    >
      {(Object.keys(SORTS) as Array<Sort>)
        // Only someone who sees claims can sort by them
        .filter((s) => s !== 'open' || canSeeClaims)
        .map((s) => (
          <option key={s} value={s}>
            {SORTS[s]}
          </option>
        ))}
    </select>
  </label>
);

const ListView: FC<{ list: WishList; justMade: boolean }> = ({
  list,
  justMade,
}) => {
  const isAdmin = list.role === 'admin';
  const [sort, setSort] = useState<Sort>('added');
  const own = list.items.filter((i) => !i.suggestedBy);
  const musts = sorted(own.filter(stillMust), sort);
  const rest = sorted(
    own.filter((i) => !stillMust(i)),
    sort,
  );
  const ideas = mustHavesFirst(
    list.items.filter((i) => i.suggestedBy && !i.extra),
    sort,
  );
  const extras = list.items.filter((i) => i.extra);
  // Givers can't add or claim once it's over; its runners still can
  const open = isAdmin || !list.ended;
  const mine = list.items.filter((i) => i.claim?.mine);
  const when = occasionDate(list.date);
  const them = recipient(list);
  // Who givers' ideas and extras are kept from, unless everyone running it sees them
  const owner = list.kind === 'someone' ? names(keptFrom(list)) : them;
  const shownToAll = allSee(list);
  const myId = useAuth().user?.id;
  const facts = listFacts(list);
  // On a list for someone, who runs it besides you and who it's for
  const withYou = list.admins.filter(
    (a) => a.id !== myId && a.id !== list.forUser?.id,
  );

  return (
    <div className="flex flex-col gap-5 w-full pb-12">
      {isAdmin && (
        <HeaderActions>
          <ListTools list={list} />
        </HeaderActions>
      )}
      <header className="flex flex-col gap-2.5 pt-2">
        {when && <Kicker>{when}</Kicker>}
        <h1 className="text-[2.6rem] leading-[1.02] tracking-[-0.01em] text-(--w-deep) break-words">
          <Title title={list.title} />
        </h1>
        <p className="flex items-center gap-2 text-(--w-deep)">
          {/* Who it's for, not who made it */}
          <Avatars users={listFaces(list)} />
          {isAdmin && list.kind === 'someone'
            ? `for ${list.forUser?.id === myId ? 'you' : list.forName}${withYou.length > 0 ? `, with ${names(withYou)}` : ''}`
            : isAdmin
              ? list.admins.length > 1
                ? `run by you & ${names(list.admins.filter((a) => a.id !== myId))}`
                : 'your list'
              : list.kind === 'someone'
                ? `for ${list.forName}, from ${names(list.admins.filter((a) => a.id !== list.forUser?.id))}`
                : `${them}'s list`}
        </p>
        {facts && (
          <p className="text-sm italic leading-snug text-(--w-soft)">{facts}</p>
        )}
        {list.description && (
          <p className="pt-1 text-lg leading-relaxed whitespace-pre-line break-words">
            {list.description}
          </p>
        )}
      </header>

      {/* Adding things is what its runners come back for, so it's first */}
      {isAdmin && <AddItem list={list} mode="item" />}

      {list.ended && (
        <p className="px-4 py-3 rounded-2xl bg-(--w-banner) leading-snug">
          {isAdmin
            ? 'this list has ended. change its date in settings to reopen it.'
            : 'this list has ended.'}
        </p>
      )}
      {isAdmin && justMade && (
        <p className="px-4 py-3 rounded-2xl bg-(--w-card) text-xl leading-tight animate-pop">
          your list is ready
        </p>
      )}

      {mine.length > 0 && (
        <p className="flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-(--w-banner)">
          <span className="grid place-items-center shrink-0 size-6 rounded-full bg-(--w-ink) text-(--w-cream) text-[0.65rem]">
            <FontAwesomeIcon icon={faCheck} />
          </span>
          you got {mine.length} {mine.length === 1 ? 'thing' : 'things'}
        </p>
      )}

      <section className="flex flex-col gap-3 pt-3">
        <SectionHead
          count={own.length}
          aside={
            own.length > 2 && (
              <SortMenu
                sort={sort}
                onChange={setSort}
                canSeeClaims={list.canClaim}
              />
            )
          }
        >
          {isAdmin ? 'on the list' : `${them} would love`}
        </SectionHead>
        {own.length === 0 && (
          <Message>{isAdmin ? 'nothing yet.' : 'nothing on it yet.'}</Message>
        )}
        {/* Must haves on top, then everything else, each in the order picked */}
        {musts.length > 0 && (
          <Masonry label="must haves">
            {musts.map((item) => (
              <ItemCard key={item.id} list={list} item={item} />
            ))}
          </Masonry>
        )}
        {musts.length > 0 && rest.length > 0 && (
          <Kicker className="pt-2">everything else</Kicker>
        )}
        {rest.length > 0 && (
          <Masonry>
            {rest.map((item) => (
              <ItemCard key={item.id} list={list} item={item} />
            ))}
          </Masonry>
        )}
      </section>

      {/* Givers' ideas: for the other givers, and the admins only when nothing's a surprise */}
      {((!isAdmin && open) || ideas.length > 0) && (
        <section className="flex flex-col gap-3 pt-4">
          <SectionHead>ideas from friends</SectionHead>
          <Message>
            {isAdmin
              ? 'friends can claim these too.'
              : shownToAll
                ? 'add an idea for everyone.'
                : `only friends see these, not ${owner}.`}
          </Message>
          {ideas.length > 0 && (
            <Masonry>
              {ideas.map((item) => (
                <ItemCard key={item.id} list={list} item={item} />
              ))}
            </Masonry>
          )}
          {!isAdmin && open && <AddItem list={list} mode="idea" />}
        </section>
      )}

      {/* Gifts got off the list, posted so nobody doubles up on them either */}
      {((!isAdmin && open) || extras.length > 0) && (
        <section className="flex flex-col gap-3 pt-4">
          <SectionHead>gifts not on the list</SectionHead>
          <Message>
            {isAdmin
              ? 'friends got these.'
              : shownToAll
                ? 'got something else? post it so nobody doubles up.'
                : `got something else? post it so nobody doubles up. ${owner} won't see it.`}
          </Message>
          {extras.length > 0 && (
            <Masonry>
              {extras.map((item) => (
                <ItemCard key={item.id} list={list} item={item} />
              ))}
            </Masonry>
          )}
          {!isAdmin && open && <AddItem list={list} mode="extra" />}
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
