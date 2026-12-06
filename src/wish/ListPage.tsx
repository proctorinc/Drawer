import { Children, useEffect, useRef, useState } from 'react';
import { Link, getRouteApi } from '@tanstack/react-router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowDownWideShort,
  faBagShopping,
  faCheck,
  faCommentDots,
  faGear,
  faLightbulb,
  faPlus,
  faShareNodes,
  faStar,
  faStore,
  faTrash,
} from '@fortawesome/free-solid-svg-icons';
import {
  isNotFound,
  useAddItems,
  useEditItem,
  useList,
  useRemoveItem,
} from './api';
import { AddThings, isSearchPicture } from './AddThings';
import {
  AnswerQuestions,
  askable,
  askedCount,
  openCount,
} from './AnswerQuestions';
import { CategoryArt } from './CategoryArt';
import { detailTags } from './questions';
import { ItemFields } from './ItemFields';
import { BOUGHT_BAR, ItemSheet } from './ItemSheet';
import { MARK } from './brand';
import {
  Avatar,
  Avatars,
  Button,
  Chip,
  Drawer,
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
  listFaces,
  listOwners,
  names,
  useConfirm,
} from './ui';
import { byStore, storeOf } from './stores';
import { countdown, occasionDay, youAll } from './words';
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
import type { AdminsSee, Item, ItemInput, WishList } from './types';
import type { User } from '@/api/Api';
import type { FC, ReactNode, RefObject } from 'react';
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

/**
 * Whether the page has scrolled the list's name up under the top bar, so the bar can
 * carry it instead
 */
const useScrolledPast = (ref: RefObject<HTMLElement | null>) => {
  const [past, setPast] = useState(false);
  useEffect(() => {
    const check = () => {
      const el = ref.current;
      const bar = document.getElementById(HEADER_ACTIONS)?.closest('header');
      if (!el || !bar) return;
      setPast(
        el.getBoundingClientRect().bottom < bar.getBoundingClientRect().bottom,
      );
    };
    check();
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    return () => {
      window.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
    };
  }, [ref]);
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
      className={cn(
        'grid transition-[grid-template-rows] duration-200 ease-out',
        shown ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
      )}
    >
      <div className="overflow-hidden">
        <div
          className={cn(
            'flex items-center gap-2.5 px-4 sm:px-6 lg:px-8 pt-1 pb-2.5 border-b border-(--w-line)/50 transition-[opacity,translate] duration-200 ease-out',
            shown ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2',
          )}
        >
          <Avatars users={listFaces(list)} />
          <span className="flex flex-col min-w-0">
            <span className="text-lg leading-tight text-(--w-deep) truncate">
              <Title title={list.title} />
            </span>
            <span className="text-sm leading-tight text-(--w-soft) truncate">
              {byline}
            </span>
          </span>
        </div>
      </div>
    </div>
  </UnderHeader>
);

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
    // Kept from who it's for altogether, said first so it's never missed
    const hidden =
      list.kind === 'someone' && list.hiddenFromThem
        ? `hidden from ${list.forName} · `
        : '';
    return `${hidden}${seenBy} · ${claims}${theirs}`;
  }
  if (list.ended) return '';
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

/**
 * A thing opened up, in a drawer over the list: its fields to change, with saving and
 * taking it off at the bottom. The cards are too narrow to edit in.
 */
const ItemDrawer: FC<{
  list: WishList;
  item: Item;
  /** Closed; taken says to take the thing off, once the drawer's out of the way */
  onClose: (taken: boolean) => void;
}> = ({ list, item, onClose }) => {
  const edit = useEditItem(list.id);
  const note = useNote();
  const confirm = useConfirm();
  const [taken, setTaken] = useState(false);
  const [draft, setDraft] = useState<ItemInput>({
    name: item.name,
    url: item.url,
    image: item.image,
    price: item.price,
    note: item.note,
    starred: item.starred,
    quantity: item.quantity,
    details: item.details,
  });
  const valid = !!draft.name.trim();
  const save = () =>
    edit.mutate(
      { itemId: item.id, item: draft },
      {
        onSuccess: () => {
          mark(`changed:${item.id}`);
          sound.saved();
          note('saved');
        },
      },
    );
  const takeOff = async () => {
    const ok = await confirm({
      title: `take “${item.name}” off?`,
      confirmLabel: 'take it off',
      cancelLabel: 'keep it',
    });
    if (ok) setTaken(true);
  };
  const busy = edit.isPending || taken;

  return (
    <Drawer
      title="change it"
      onClose={() => onClose(taken)}
      done={edit.isSuccess || taken}
      footer={
        <>
          <Button
            variant="soft"
            icon={faTrash}
            className="flex-1"
            disabled={busy}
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
        <ItemFields
          item={draft}
          onChange={setDraft}
          open
          category={item.category}
        />
        {edit.isError && <Message error>{edit.error.message}</Message>}
      </form>
    </Drawer>
  );
};

/** Search pictures run from 4:3 wide to 4:5 tall: a little room for tall things, no more */
const searchShape = (shape: number) => Math.min(4 / 3, Math.max(4 / 5, shape));

const ItemCard: FC<{ list: WishList; item: Item }> = ({ list, item }) => {
  // Tapped, it opens up to the whole screen; changing it goes on from there
  const [opened, setOpened] = useState<'details' | 'edit' | null>(null);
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
  // A searched-for picture shows the kind of thing, not the thing: the app's flower sits
  // small in its corner to say so. With no picture at all, the plate holds a drawing of
  // its kind instead.
  const guessed = !!item.image && !noPicture && isSearchPicture(item.image);
  const hasPicture = !!item.image && !noPicture && !guessed;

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
            alt="a picture of something like it"
            loading="lazy"
            referrerPolicy="no-referrer"
            onShown={(img) =>
              img.naturalHeight > 0 &&
              setShape(img.naturalWidth / img.naturalHeight)
            }
            onError={() => setNoPicture(true)}
            className="absolute inset-0 size-full object-cover bg-white"
          />
          {/* The app's flower, small in the corner: a stand-in, not the very thing */}
          <img
            src={MARK}
            alt=""
            className="absolute bottom-2 right-2 size-6 opacity-85"
          />
        </>
      ) : (
        <CategoryArt category={item.category} className="w-2/5 max-w-28" />
      )}
    </div>
  );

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
        <span className="absolute -top-2.5 left-3 z-10 flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-(--w-gold) text-xs italic">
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
          onClick={() => setOpened('details')}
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
                  className="px-2 py-0.5 rounded-full bg-(--w-banner) text-xs leading-snug break-words"
                >
                  {tag}
                </li>
              ))}
            </ul>
          )}
          {item.note && (
            <p className="text-sm leading-snug italic text-(--w-soft) break-words">
              “{item.note}”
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
      {opened === 'details' && (
        <ItemSheet
          list={list}
          item={item}
          onClose={(then) => setOpened(then ?? null)}
        />
      )}
      {opened === 'edit' && (
        <ItemDrawer
          list={list}
          item={item}
          onClose={(taken) => {
            setOpened(null);
            if (taken) takeOff();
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

type AddMode = 'item' | 'idea' | 'gift';

const ADD_MODES: Record<
  AddMode,
  {
    icon: IconDefinition;
    open: string;
    heading: string;
    placeholder: string;
    submit: (n: number, bought: boolean) => string;
    /** Offers "I already bought it", which posts them as gifts got off the list */
    bought?: string;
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
    submit: (n, bought) =>
      bought
        ? n === 1
          ? 'post it as bought'
          : `post ${n} as bought`
        : n === 1
          ? 'suggest it'
          : `suggest ${n} things`,
    bought: 'I already bought it',
  },
  // A list that isn't taking ideas: a giver can still post what they got off it
  gift: {
    icon: faBagShopping,
    open: 'got something not on the list?',
    heading: 'something you got',
    placeholder: 'what you got, or a link',
    submit: (n) => (n === 1 ? 'post it as bought' : `post ${n} as bought`),
  },
};

/**
 * Things to put on the list (an admin's), or a giver's ideas for it: ones they've already
 * bought post as gifts got off the list, so nobody else gets them too. Opens a sheet you can paste a whole list into.
 */
const AddItem: FC<{ list: WishList; mode: AddMode; floating?: string }> = ({
  list,
  mode,
  floating,
}) => {
  const add = useAddItems(list.id);
  const play = useMoment();
  const note = useNote();
  const { icon, open, heading, placeholder, submit, bought } = ADD_MODES[mode];
  const post = async (items: Array<ItemInput>, alreadyGot: boolean) => {
    const got = alreadyGot || mode === 'gift';
    const before = new Set(list.items.map((i) => i.id));
    const done = add.mutateAsync(items.map((i) => ({ ...i, extra: got })));
    // Already bought is still buying: the same moment as tapping "I'll get it"
    if (got) {
      done.catch(() => {});
      play({
        into: () => document.getElementById(BOUGHT_BAR),
        title: 'bought',
        name: items.length === 1 ? items[0].name : `${items.length} things`,
        sub: 'posted, so nobody doubles up',
        until: done,
      });
    }
    const now = await done;
    // The new cards settle in with a ring, so they're easy to find
    now.items
      .filter((i) => !before.has(i.id))
      .forEach((i) => mark(`added:${i.id}`));
    if (!got) sound.added();
    if (!got)
      note(
        mode === 'idea'
          ? items.length === 1
            ? 'suggested it'
            : `suggested ${items.length} things`
          : items.length === 1
            ? 'added it'
            : `added ${items.length} things`,
      );
  };
  return (
    <AddThings
      floating={floating}
      icon={icon}
      label={open}
      heading={heading}
      placeholder={placeholder}
      submitLabel={submit}
      boughtLabel={bought}
      variant={mode === 'item' ? 'primary' : 'soft'}
      onAdd={post}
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

/** How long until the list's day; tap it to see the day itself */
const Countdown: FC<{ date: string }> = ({ date }) => {
  const [showDay, setShowDay] = useState(false);
  const left = countdown(date);
  if (!left) return null;
  return (
    <button
      type="button"
      onClick={() => setShowDay((s) => !s)}
      aria-label={`${left}, ${occasionDay(date)}`}
      className="self-start text-sm italic text-(--w-soft) underline decoration-dotted underline-offset-4 cursor-pointer"
    >
      <span key={String(showDay)} className="wish-swap inline-block">
        {showDay ? occasionDay(date) : left}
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

/** A small menu for the order things show in */
const SortMenu: FC<{
  sort: Sort;
  onChange: (sort: Sort) => void;
  canSeeClaims: boolean;
}> = ({ sort, onChange, canSeeClaims }) => (
  // A pill the stores chip's size, its icon inside, so the two sit as one row
  <label className="wish-press flex items-center gap-1.5 pl-3 pr-1.5 py-1.5 rounded-full bg-(--w-card) hover:bg-(--w-banner) text-sm leading-none text-(--w-ink) cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-(--w-ink)">
    <FontAwesomeIcon
      icon={faArrowDownWideShort}
      className="text-xs text-(--w-soft)"
    />
    <span className="sr-only">sort</span>
    <select
      value={sort}
      onChange={(e) => onChange(e.target.value as Sort)}
      // As wide as the picked order, not the longest one
      className="field-sizing-content bg-transparent cursor-pointer outline-none"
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

/** A small pill with an icon and a count, tapped for more; its label says what it counts */
const Tally: FC<{
  icon: IconDefinition;
  count: number;
  label: string;
  loud?: boolean;
  pressed?: boolean;
  onClick: () => void;
}> = ({ icon, count, label, loud, pressed, onClick }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    aria-expanded={pressed}
    onClick={onClick}
    className={cn(
      'wish-press wish-in flex items-center gap-1.5 h-8 pl-2.5 pr-3 rounded-full text-sm leading-none cursor-pointer',
      loud
        ? 'bg-(--w-gold) text-(--w-ink)'
        : 'bg-(--w-card) text-(--w-ink) hover:bg-(--w-banner)',
      pressed && 'bg-(--w-banner)',
    )}
  >
    <FontAwesomeIcon icon={icon} className="text-xs opacity-70" />
    <span key={count} className="wish-swap tabular-nums">
      {count}
    </span>
  </button>
);

/** What you're getting off the list: a tally, tapped open to the things themselves */
const YouGot: FC<{ items: Array<Item>; count: number }> = ({
  items,
  count,
}) => {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) =>
      !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <Tally
        icon={faCheck}
        count={count}
        label={`you got ${count} ${count === 1 ? 'thing' : 'things'}`}
        pressed={open}
        onClick={() => setOpen((o) => !o)}
      />
      {open && (
        <div className="wish-pop-in absolute left-0 top-full mt-2 z-30 w-64 max-w-[calc(100vw-2rem)] p-3 rounded-2xl bg-(--w-card) shadow-lg">
          <p className="pb-1.5 text-sm text-(--w-soft)">
            you got {count} {count === 1 ? 'thing' : 'things'}
          </p>
          <ul className="flex flex-col gap-1">
            {items.map((i) => (
              <li
                key={i.id}
                className="flex items-start gap-2 leading-snug break-words"
              >
                <FontAwesomeIcon
                  icon={faCheck}
                  className="shrink-0 pt-1 text-[0.6rem] text-(--w-soft)"
                />
                {i.name}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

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
  const shown = list.items.filter(
    (i) => store === null || storeOf(i.url).key === store,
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
  // Givers can't add or claim once it's over; its runners still can
  const open = isAdmin || !list.ended;
  const mine = list.items.filter((i) => i.claim?.mine);
  // Held while a purchase's moment is up, so it ticks over as the page comes back
  const mineCount = useSettled(mine.length);
  // Only for whoever sees what's taken: a surprise stays one
  const seesBought = !isAdmin || list.youSee !== 'nothing';
  const them = recipient(list);
  // Who givers' ideas and extras are kept from, unless everyone running it sees them
  const owner =
    list.kind === 'someone' || keptFrom(list).length < list.admins.length
      ? names(keptFrom(list))
      : them;
  const shownToAll = allSee(list);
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
  // Its runners' open questions (a sweater's size), gone through one at a time
  const questionsOpen = openCount(askable(list));
  // How many of those a giver asked, waiting on an answer
  const fromGivers = askedCount(askable(list));
  const [answering, setAnswering] = useState(false);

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
          <ListTools list={list} />
        </HeaderActions>
      )}
      <header className="flex flex-col gap-2.5 pt-2">
        <Countdown date={list.date} />
        <h1
          ref={titleRef}
          className="text-[2.6rem] leading-[1.02] tracking-[-0.01em] text-(--w-deep) break-words"
        >
          <Title title={list.title} />
        </h1>
        <p className="flex items-center gap-2 text-(--w-deep)">
          {/* Who it's for, not who made it */}
          <Avatars users={listFaces(list)} />
          {byline}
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

      {seesBought && <BoughtBar items={list.items} />}

      {(questionsOpen > 0 || mineCount > 0) && (
        <div className="flex flex-wrap items-center gap-2 -mt-2">
          {questionsOpen > 0 && (
            <Tally
              icon={faCommentDots}
              count={questionsOpen}
              // A giver asked something: it's someone waiting, so it stands out
              loud={fromGivers > 0}
              label={
                fromGivers > 0
                  ? `${questionsOpen} to answer, ${fromGivers} from givers`
                  : `${questionsOpen} ${questionsOpen === 1 ? 'question' : 'questions'} to help givers`
              }
              onClick={() => setAnswering(true)}
            />
          )}
          {mineCount > 0 && <YouGot items={mine} count={mineCount} />}
        </div>
      )}
      {answering && (
        <AnswerQuestions list={list} onClose={() => setAnswering(false)} />
      )}

      {/* Adding things is what its runners come back for: it floats in the corner, in
          thumb's reach */}
      {isAdmin && <AddItem list={list} mode="item" floating="add" />}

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

      <section className="flex flex-col gap-3 pt-3">
        <SectionHead count={own.length}>
          {isAdmin ? 'on the list' : `${them} would love`}
        </SectionHead>
        {/* The ways to look through it get their own row, so a long name above has room */}
        {(canGroup || canSort) && (
          <div className="flex flex-wrap items-center gap-2 -mt-1">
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
            {canSort && (
              <SortMenu
                sort={sort}
                onChange={setSort}
                canSeeClaims={list.canClaim}
              />
            )}
          </div>
        )}
        {grouped && (
          <StoreFilter items={list.items} store={store} onChange={setStore} />
        )}
        {own.length === 0 && (
          <Message>
            {store !== null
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
                <span className="text-sm text-(--w-soft)">{items.length}</span>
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

      {/* Givers' ideas, and gifts they got off the list (posted so nobody doubles up):
          for the other givers, and the admins only when nothing's a surprise */}
      {((!isAdmin && open) || ideas.length > 0 || extras.length > 0) && (
        <section className="flex flex-col gap-3 pt-4">
          <SectionHead>
            {list.noSuggestions && ideas.length === 0
              ? 'from friends'
              : 'ideas from friends'}
          </SectionHead>
          <Message>
            {isAdmin
              ? 'add one to the list to make it yours, or leave it for friends to claim.'
              : `${
                  list.noSuggestions
                    ? "this list isn't taking ideas, but post anything you got that's not on it."
                    : 'add an idea, or something you already got.'
                }${shownToAll ? '' : ` only friends see these, not ${owner}.`}`}
          </Message>
          {ideas.length > 0 && (
            <Masonry>
              {ideas.map((item) => (
                <ItemCard key={item.id} list={list} item={item} />
              ))}
            </Masonry>
          )}
          {extras.length > 0 && (
            <>
              <Kicker className="pt-2">got off the list</Kicker>
              <Masonry label="got off the list">
                {extras.map((item) => (
                  <ItemCard key={item.id} list={list} item={item} />
                ))}
              </Masonry>
            </>
          )}
          {!isAdmin && open && (
            <AddItem list={list} mode={list.noSuggestions ? 'gift' : 'idea'} />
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
