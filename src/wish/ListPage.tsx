import { Children, useState } from 'react';
import { createPortal } from 'react-dom';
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
  isNotFound,
  useAddItem,
  useClaim,
  useEditItem,
  useList,
  useMarkBought,
  useRemoveItem,
} from './api';
import { ItemFields } from './ItemFields';
import { useOccasionTheme } from './theme';
import { emptyItem } from './types';
import {
  Avatar,
  Avatars,
  Button,
  IconButton,
  ItemImage,
  Kicker,
  Loading,
  Message,
  SectionHead,
  firstName,
  names,
  useConfirm,
} from './ui';
import { occasionDate, themeOf, youAll } from './words';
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
const ShareCard: FC<{ list: WishList; justMade: boolean }> = ({
  list,
  justMade,
}) => {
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
  const seenBy =
    list.visibility === 'chosen'
      ? `just ${names(list.viewers)} can see it`
      : list.visibility === 'friends'
        ? 'all your friends can see it on their home page'
        : 'anyone with the link can see it';
  return (
    <div
      className={cn(
        'flex flex-col gap-3 p-4 rounded-3xl',
        justMade ? 'bg-(--w-card) animate-pop' : 'bg-(--w-banner)',
      )}
    >
      {justMade && <p className="text-2xl leading-tight">your list is ready</p>}
      <p className="leading-snug text-(--w-soft)">
        {seenBy}. {list.visibility !== 'friends' && 'send them the link:'}
      </p>
      <div className="flex gap-2">
        <Button
          size="sm"
          className="flex-1"
          icon={copied ? faCheck : faShareNodes}
          onClick={() => void share()}
        >
          {copied ? 'link copied' : 'share the link'}
        </Button>
        <Link
          to="/wish/$id/settings"
          params={{ id: list.id }}
          aria-label="list settings"
          title="list settings"
          className="grid place-items-center size-10 rounded-full bg-(--w-card) hover:bg-(--w-plate) transition-colors"
        >
          <FontAwesomeIcon icon={faGear} className="text-sm" />
        </Link>
      </div>
    </div>
  );
};

/** What the list's admins can and can't see, said plainly at the top */
const HowItWorks: FC<{ list: WishList }> = ({ list }) => {
  if (list.role === 'admin') {
    const you = youAll(list.admins.length);
    const line =
      list.adminsSee === 'nothing'
        ? `it's a surprise: ${you} won't see what's claimed or what friends suggest.`
        : list.adminsSee === 'taken'
          ? `${you}'ll see what's taken, never who's getting it.`
          : `${you} see who's getting what, and can claim things too.`;
    return <Message>{line}</Message>;
  }
  const them = list.kind === 'someone' ? names(list.admins) : recipient(list);
  const line =
    list.adminsSee === 'nothing'
      ? `${them} can't see who's getting what, so it stays a surprise.`
      : list.adminsSee === 'taken'
        ? `${them} can see something's taken, but not who's getting it.`
        : `${them} can see who's getting what.`;
  return <Message>tap “I'll get it” so nobody doubles up. {line}</Message>;
};

/** Who's getting a thing, and your part in it */
const ClaimArea: FC<{ list: WishList; item: Item }> = ({ list, item }) => {
  const claim = useClaim(list.id);
  const bought = useMarkBought(list.id);
  const busy = claim.isPending || bought.isPending;
  const error = claim.error ?? bought.error;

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
  } else if (item.claim?.mine) {
    body = (
      <div className="flex flex-col gap-1.5">
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={item.claim.bought}
            disabled={busy}
            onChange={(e) =>
              bought.mutate({ itemId: item.id, bought: e.target.checked })
            }
            className="size-4 accent-(--w-ink) cursor-pointer"
          />
          {item.claim.bought ? 'bought it!' : "you're getting this. bought it?"}
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() => claim.mutate({ itemId: item.id, claim: false })}
          className="self-start text-sm text-(--w-soft) underline decoration-dotted hover:text-(--w-ink) cursor-pointer"
        >
          let it go
        </button>
      </div>
    );
  } else if (item.claim?.by) {
    body = (
      <span className="flex items-center gap-1.5 text-sm text-(--w-soft)">
        <Avatar user={item.claim.by} size="xs" />
        {firstName(item.claim.by)}
        {item.claim.bought ? ' got it' : "'s getting it"}
        {item.claim.bought && (
          <FontAwesomeIcon icon={faCheck} className="text-xs" />
        )}
      </span>
    );
  } else if (item.claim) {
    // An admin who only sees that it's taken
    body = (
      <span className="self-start px-2.5 py-1 rounded-full bg-(--w-chip) text-sm italic text-(--w-soft)">
        taken
      </span>
    );
  } else if (list.canClaim && !list.ended) {
    body = (
      <Button
        size="sm"
        className="w-full"
        disabled={busy}
        busy={claim.isPending}
        onClick={() => claim.mutate({ itemId: item.id, claim: true })}
      >
        I'll get it
      </Button>
    );
  }
  if (!body && !error) return null;
  return (
    <div className="flex flex-col gap-1.5 pt-2">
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

/** Changing a thing, in a sheet over the list: the cards are too narrow to edit in */
const EditSheet: FC<{
  list: WishList;
  item: Item;
  onClose: () => void;
}> = ({ list, item, onClose }) => {
  const edit = useEditItem(list.id);
  const [draft, setDraft] = useState<ItemInput>({
    name: item.name,
    url: item.url,
    image: item.image,
    price: item.price,
    note: item.note,
    starred: item.starred,
  });
  return createPortal(
    <div
      data-occasion={themeOf(list) || undefined}
      className="wish-theme fixed inset-0 z-40 flex items-end sm:items-center justify-center p-3 animate-rise"
      style={{ backgroundColor: 'rgb(43 37 32 / 0.4)' }}
      onClick={onClose}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          edit.mutate({ itemId: item.id, item: draft }, { onSuccess: onClose });
        }}
        className="flex flex-col gap-3 w-full max-w-md max-h-[90svh] overflow-y-auto p-4 rounded-3xl bg-(--w-page)"
      >
        <p className="px-1 text-2xl">change it</p>
        <ItemFields item={draft} onChange={setDraft} autoFocus open />
        {edit.isError && <Message error>{edit.error.message}</Message>}
        <div className="flex gap-2">
          <Button variant="soft" className="flex-1" onClick={onClose}>
            cancel
          </Button>
          <Button
            type="submit"
            className="flex-1"
            disabled={!draft.name.trim() || edit.isPending}
            busy={edit.isPending}
          >
            save
          </Button>
        </div>
      </form>
    </div>,
    document.body,
  );
};

const ItemCard: FC<{ list: WishList; item: Item }> = ({ list, item }) => {
  const [editing, setEditing] = useState(false);
  const [noPicture, setNoPicture] = useState(false);
  const remove = useRemoveItem(list.id);
  const confirm = useConfirm();
  // Someone else has it: it fades back so the open ones stand out
  const othersHaveIt =
    !!item.claim && !item.claim.mine && list.role === 'giver';
  const struck = item.claim?.bought && !item.extra;
  const hasPicture = !!item.image && !noPicture;

  // A picture is just the picture; with none, the name sits on a tinted plate
  const plate = hasPicture ? (
    <ItemImage src={item.image} onMissing={() => setNoPicture(true)} />
  ) : (
    <div className="px-3 py-5 rounded-2xl bg-(--w-plate) text-center">
      <p
        title={item.name}
        className={cn(
          'text-xl leading-tight italic text-(--w-deep) break-words line-clamp-5',
          struck && 'line-through',
        )}
      >
        {item.name}
      </p>
    </div>
  );

  return (
    <div className="relative">
      {item.starred && (
        <span className="absolute -top-2.5 left-3 z-10 flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-(--w-gold) text-xs italic">
          <FontAwesomeIcon icon={faStar} className="text-[0.6rem]" />
          must have
        </span>
      )}
      {/* The list's runners get their pencil and bin floating on the card's corner */}
      {item.canEdit && (
        <div className="absolute -top-2 -right-1.5 z-10 flex gap-1">
          <IconButton
            icon={faPen}
            label="change it"
            className="size-7 text-[0.65rem] bg-(--w-banner) shadow-[0_0_0_2px_var(--w-page)]"
            onClick={() => setEditing(true)}
          />
          <IconButton
            icon={faTrash}
            label="take it off"
            className="size-7 text-[0.65rem] bg-(--w-banner) shadow-[0_0_0_2px_var(--w-page)]"
            onClick={() =>
              void confirm({
                title: `take “${item.name}” off?`,
                confirmLabel: 'take it off',
                cancelLabel: 'keep it',
              }).then((ok) => ok && remove.mutate(item.id))
            }
          />
        </div>
      )}
      <div
        className={cn(
          'flex flex-col p-[7px] rounded-[1.4rem] bg-(--w-card) transition-opacity',
          othersHaveIt && 'opacity-60',
        )}
      >
        {item.url ? (
          <a
            href={item.url}
            target="_blank"
            rel="noreferrer noopener"
            aria-hidden="true"
            tabIndex={-1}
          >
            {plate}
          </a>
        ) : (
          plate
        )}
        <div className="flex flex-col gap-1 px-1.5 pt-2.5 pb-1">
          {hasPicture && (
            <p
              title={item.name}
              className={cn(
                'leading-snug break-words line-clamp-3',
                struck && 'line-through',
              )}
            >
              {item.name}
            </p>
          )}
          {(item.price || item.url) && (
            <p className="flex items-center gap-2 min-w-0 text-sm">
              {item.price && <span className="shrink-0">{item.price}</span>}
              {item.url && (
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="flex items-center gap-1 min-w-0 text-(--w-soft) underline decoration-dotted hover:text-(--w-ink)"
                >
                  <span className="truncate">{hostOf(item.url)}</span>
                  <FontAwesomeIcon
                    icon={faArrowUpRightFromSquare}
                    className="shrink-0 text-[0.6rem]"
                  />
                </a>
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
        <EditSheet list={list} item={item} onClose={() => setEditing(false)} />
      )}
    </div>
  );
};

/**
 * Cards in two columns, Pinterest style: each column stacks its own, so no card stretches
 * to match its neighbor. They go left, right, left… so the order picked still reads
 * across the page.
 */
const Masonry: FC<{ children: ReactNode; label?: string }> = ({
  children,
  label,
}) => {
  const cards = Children.toArray(children);
  const column = (side: number) => (
    <div className="flex flex-col flex-1 min-w-0 gap-4">
      {cards.filter((_, i) => i % 2 === side)}
    </div>
  );
  return (
    <div aria-label={label} className="flex items-start gap-2.5 pt-2">
      {column(0)}
      {column(1)}
    </div>
  );
};

type AddMode = 'item' | 'idea' | 'extra';

const ADD_MODES: Record<
  AddMode,
  { icon: IconDefinition; open: string; submit: string }
> = {
  item: { icon: faPlus, open: 'add something', submit: 'add it' },
  idea: { icon: faLightbulb, open: 'suggest something', submit: 'suggest it' },
  extra: {
    icon: faBagShopping,
    open: 'I got something else',
    submit: 'post it',
  },
};

/**
 * A thing to put on the list (an admin's), an idea for it, or a gift a giver got that
 * wasn't on it, posted so nobody else gets it too
 */
const AddItem: FC<{ list: WishList; mode: AddMode }> = ({ list, mode }) => {
  const [item, setItem] = useState<ItemInput | null>(null);
  const add = useAddItem(list.id);
  const { icon, open, submit } = ADD_MODES[mode];
  if (!item)
    return (
      <Button
        variant="dashed"
        className="w-full"
        icon={icon}
        onClick={() => setItem(emptyItem())}
      >
        {open}
      </Button>
    );
  return (
    <form
      className="flex flex-col gap-2 animate-rise"
      onSubmit={(e) => {
        e.preventDefault();
        add.mutate(
          { ...item, extra: mode === 'extra' },
          { onSuccess: () => setItem(emptyItem()) },
        );
      }}
    >
      <ItemFields
        item={item}
        onChange={setItem}
        autoFocus
        placeholder={mode === 'extra' ? 'what did you get?' : undefined}
      />
      {add.isError && <Message error>{add.error.message}</Message>}
      <div className="flex gap-2">
        <Button
          type="submit"
          size="sm"
          disabled={!item.name.trim() || add.isPending}
          busy={add.isPending}
        >
          {submit}
        </Button>
        <Button variant="soft" size="sm" onClick={() => setItem(null)}>
          done
        </Button>
      </div>
    </form>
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

/** Items in the order picked; ones with no price go last; ties stay as added */
const sorted = (items: Array<Item>, sort: Sort) =>
  [...items].sort((a, b) => {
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

/** Must haves first, always; the order picked within each */
const mustHavesFirst = (items: Array<Item>, sort: Sort) => [
  ...sorted(
    items.filter((i) => i.starred),
    sort,
  ),
  ...sorted(
    items.filter((i) => !i.starred),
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
  useOccasionTheme(themeOf(list));
  const isAdmin = list.role === 'admin';
  const [sort, setSort] = useState<Sort>('added');
  const own = list.items.filter((i) => !i.suggestedBy);
  const musts = sorted(
    own.filter((i) => i.starred),
    sort,
  );
  const rest = sorted(
    own.filter((i) => !i.starred),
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
  const owner = list.kind === 'someone' ? names(list.admins) : them;
  const myId = useAuth().user?.id;

  return (
    <div className="flex flex-col gap-5 w-full pb-12">
      <header className="flex flex-col gap-2.5 pt-2">
        {when && <Kicker>{when}</Kicker>}
        <h1 className="text-[2.6rem] leading-[1.02] tracking-[-0.01em] text-(--w-deep) break-words">
          <Title title={list.title} />
        </h1>
        <p className="flex items-center gap-2 text-(--w-deep)">
          <Avatars users={list.admins} />
          {isAdmin
            ? list.admins.length > 1
              ? `run by you & ${names(list.admins.filter((a) => a.id !== myId))}`
              : 'your list'
            : list.kind === 'someone'
              ? `for ${list.forName}, from ${names(list.admins)}`
              : `${them}'s list`}
        </p>
        {list.description && (
          <p className="pt-1 text-lg leading-relaxed whitespace-pre-line break-words">
            {list.description}
          </p>
        )}
      </header>

      {list.ended && (
        <p className="px-4 py-3 rounded-2xl bg-(--w-banner) leading-snug">
          {isAdmin
            ? "this list has ended, so it's off friends' home pages. push its date back in settings to keep it going."
            : "this list has ended, so there's nothing more to claim."}
        </p>
      )}
      {isAdmin && <ShareCard list={list} justMade={justMade} />}
      {open && <HowItWorks list={list} />}

      {mine.length > 0 && (
        <p className="flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-(--w-banner)">
          <span className="grid place-items-center shrink-0 size-6 rounded-full bg-(--w-ink) text-(--w-cream) text-[0.65rem]">
            <FontAwesomeIcon icon={faCheck} />
          </span>
          you're getting {mine.length} {mine.length === 1 ? 'thing' : 'things'}
          {mine.some((i) => i.claim?.bought) &&
            ` (${mine.filter((i) => i.claim?.bought).length} bought)`}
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
          <Message>
            {isAdmin
              ? 'nothing yet. add the first thing below.'
              : 'nothing on it yet. check back soon, or suggest an idea below.'}
          </Message>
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
        {isAdmin && (
          <div className="pt-2">
            <AddItem list={list} mode="item" />
          </div>
        )}
      </section>

      {/* Givers' ideas: for the other givers, and the admins only when nothing's a surprise */}
      {((!isAdmin && open) || ideas.length > 0) && (
        <section className="flex flex-col gap-3 pt-4">
          <SectionHead>ideas from friends</SectionHead>
          <Message>
            {isAdmin
              ? 'things friends thought of. they can claim them too.'
              : list.adminsSee === 'everything'
                ? "got an idea that isn't on the list? add it for everyone."
                : `got an idea that isn't on the list? only other friends will see it, not ${owner}.`}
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
              ? "things friends got that you didn't list."
              : list.adminsSee === 'everything'
                ? "got something that isn't on the list? post it so nobody gets it too."
                : `got something that isn't on the list? post it so nobody gets it too. ${owner} won't see it.`}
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
            ? "it may have been taken down, or it isn't shared with you."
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
