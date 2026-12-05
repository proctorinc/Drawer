import { useState } from 'react';
import { Link, getRouteApi } from '@tanstack/react-router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowDownWideShort,
  faArrowUpRightFromSquare,
  faBagShopping,
  faCheck,
  faGear,
  faGift,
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
import { emptyItem } from './types';
import {
  Avatar,
  Avatars,
  IconButton,
  ItemImage,
  Kicker,
  Loading,
  Message,
  SectionHead,
  names,
} from './ui';
import { occasionDate, youAll } from './words';
import type { Item, ItemInput, WishList } from './types';
import type { FC, ReactNode } from 'react';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import useAuth from '@/auth/hooks/useAuth';
import Button from '@/components/Button';
import { useConfirm } from '@/components/Confirm';
import { cn } from '@/utils';

const route = getRouteApi('/wish/$id');

/** Who the list's gifts are for, as a giver would say it */
const recipient = (list: WishList) =>
  list.kind === 'someone'
    ? list.forName
    : list.kind === 'us'
      ? names(list.admins)
      : (list.admins[0]?.username ?? 'them');

/** The site's address for the list, to send to people */
const shareURL = (id: string) => `${window.location.origin}/wish/${id}`;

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
        'flex flex-col gap-3 p-4 border-2 border-ink rounded-sketch',
        justMade ? 'bg-butter shadow-pencil animate-pop' : 'bg-sky',
      )}
    >
      {justMade && (
        <p className="font-accent font-bold text-2xl leading-none">
          your list is ready!
        </p>
      )}
      <p className="leading-snug">
        {seenBy}. {list.visibility !== 'friends' && 'send them the link:'}
      </p>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="base"
          size="sm"
          className="flex-1"
          icon={copied ? faCheck : faShareNodes}
          disableLoad
          onClick={() => void share()}
        >
          {copied ? 'link copied' : 'share the link'}
        </Button>
        <Link
          to="/wish/$id/settings"
          params={{ id: list.id }}
          aria-label="list settings"
          title="list settings"
          className="press grid place-items-center size-11 bg-white border-2 border-ink rounded-full shadow-pencil-sm hover:bg-butter/30"
        >
          <FontAwesomeIcon icon={faGear} />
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
      <span className="flex items-center gap-2 text-pencil">
        <Avatar user={item.claim.by} size="xs" />
        {item.claim.mine
          ? 'you got this'
          : `${item.claim.by.username} got this`}
        <FontAwesomeIcon icon={faCheck} />
      </span>
    );
  } else if (item.claim?.mine) {
    body = (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="flex items-center gap-2 cursor-pointer text-lg">
          <input
            type="checkbox"
            checked={item.claim.bought}
            disabled={busy}
            onChange={(e) =>
              bought.mutate({ itemId: item.id, bought: e.target.checked })
            }
            className="size-5 accent-ink cursor-pointer"
          />
          {item.claim.bought
            ? 'bought it!'
            : "you're getting this. bought it yet?"}
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() => claim.mutate({ itemId: item.id, claim: false })}
          className="text-pencil underline decoration-dotted hover:text-ink cursor-pointer"
        >
          let it go
        </button>
      </div>
    );
  } else if (item.claim?.by) {
    body = (
      <span className="flex items-center gap-2 text-pencil">
        <Avatar user={item.claim.by} size="xs" />
        {item.claim.by.username}{' '}
        {item.claim.bought ? 'got it' : "'s getting it"}
        {item.claim.bought && <FontAwesomeIcon icon={faCheck} />}
      </span>
    );
  } else if (item.claim) {
    // An admin who only sees that it's taken
    body = (
      <span className="self-start px-2.5 py-0.5 text-sm bg-line/50 border-[1.5px] border-ink rounded-full">
        taken
      </span>
    );
  } else if (list.canClaim && !list.ended) {
    body = (
      <Button
        type="button"
        size="sm"
        variant="base"
        className="self-start"
        icon={faGift}
        disableLoad
        disabled={busy}
        onClick={() => claim.mutate({ itemId: item.id, claim: true })}
      >
        I'll get it
      </Button>
    );
  }
  return (
    <>
      {body}
      {error && <Message error>{error.message}</Message>}
    </>
  );
};

const ItemRow: FC<{ list: WishList; item: Item }> = ({ list, item }) => {
  const [editing, setEditing] = useState<ItemInput | null>(null);
  const edit = useEditItem(list.id);
  const remove = useRemoveItem(list.id);
  const confirm = useConfirm();
  // Someone else has it: it fades back so the open ones stand out
  const othersHaveIt =
    !!item.claim && !item.claim.mine && list.role === 'giver';

  if (editing)
    return (
      <li className="flex flex-col gap-2">
        <ItemFields item={editing} onChange={setEditing} autoFocus open />
        {edit.isError && <Message error>{edit.error.message}</Message>}
        <div className="flex gap-2">
          <Button
            type="button"
            size="sm"
            disableLoad
            disabled={!editing.name.trim() || edit.isPending}
            onClick={() =>
              edit.mutate(
                { itemId: item.id, item: editing },
                { onSuccess: () => setEditing(null) },
              )
            }
          >
            save
          </Button>
          <Button
            type="button"
            size="sm"
            variant="base"
            disableLoad
            onClick={() => setEditing(null)}
          >
            cancel
          </Button>
        </div>
      </li>
    );

  const picture = item.image && (
    <ItemImage src={item.image} className="w-full h-52 p-0 border-0" />
  );

  // Looks the same to everyone; the list's runners just get their pencil and bin
  // floating on its corner, off the card itself
  return (
    <li className="relative">
      {item.starred && (
        <span className="absolute -top-3 left-3 z-10 flex items-center gap-1.5 px-2.5 py-1 font-accent font-bold text-sm leading-none bg-gold border-2 border-ink rounded-full">
          <FontAwesomeIcon icon={faStar} />
          must have
        </span>
      )}
      {item.canEdit && (
        <div className="absolute -top-3 -right-2 z-10 flex gap-1.5">
          <IconButton
            icon={faPen}
            label="change it"
            className="size-8 text-sm"
            onClick={() =>
              setEditing({
                name: item.name,
                url: item.url,
                image: item.image,
                price: item.price,
                note: item.note,
                starred: item.starred,
              })
            }
          />
          <IconButton
            icon={faTrash}
            label="take it off"
            className="size-8 text-sm"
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
          'flex flex-col gap-2.5 p-3 bg-white border-2 border-ink rounded-sketch transition-opacity',
          othersHaveIt && 'opacity-60',
        )}
      >
        {picture &&
          (item.url ? (
            <a
              href={item.url}
              target="_blank"
              rel="noreferrer noopener"
              aria-hidden="true"
              tabIndex={-1}
            >
              {picture}
            </a>
          ) : (
            picture
          ))}
        <div className="flex flex-col gap-1 px-1">
          <p className="flex items-baseline gap-2 font-accent font-bold text-2xl leading-tight break-words">
            <span
              title={item.name}
              className={cn(
                'line-clamp-3',
                item.claim?.bought &&
                  !item.extra &&
                  'line-through decoration-2',
              )}
            >
              {item.name}
            </span>
          </p>
          {(item.price || item.url) && (
            <p className="flex flex-wrap items-center gap-x-3 text-lg">
              {item.price && <span>{item.price}</span>}
              {item.url && (
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="flex items-center gap-1.5 underline decoration-dotted hover:text-coral"
                >
                  {hostOf(item.url)}
                  <FontAwesomeIcon
                    icon={faArrowUpRightFromSquare}
                    className="text-xs"
                  />
                </a>
              )}
            </p>
          )}
          {item.note && <p className="text-pencil leading-snug">{item.note}</p>}
          {item.suggestedBy && !item.extra && (
            <p className="flex items-center gap-1.5 text-sm text-pencil">
              <FontAwesomeIcon icon={faLightbulb} />
              {item.suggestedBy.username}'s idea
            </p>
          )}
        </div>
        <div className="flex flex-col gap-2 px-1">
          <ClaimArea list={list} item={item} />
        </div>
      </div>
    </li>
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
      <button
        type="button"
        onClick={() => setItem(emptyItem())}
        className="press flex items-center justify-center gap-2 w-full px-4 py-3 font-accent font-bold text-xl leading-none bg-white/60 border-2 border-dashed border-ink rounded-sketch cursor-pointer hover:bg-butter/30"
      >
        <FontAwesomeIcon icon={icon} />
        {open}
      </button>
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
          disableLoad
          disabled={!item.name.trim() || add.isPending}
        >
          {submit}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="base"
          disableLoad
          onClick={() => setItem(null)}
        >
          done
        </Button>
      </div>
    </form>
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
  <label className="flex items-center gap-1.5 font-sans font-normal text-sm text-pencil">
    <FontAwesomeIcon icon={faArrowDownWideShort} />
    <span className="sr-only">sort</span>
    <select
      value={sort}
      onChange={(e) => onChange(e.target.value as Sort)}
      className="py-1 pl-2 pr-1 bg-white text-ink border-2 border-ink rounded-full cursor-pointer outline-none focus:bg-butter/30"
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
    <div className="flex flex-col gap-5 w-full pb-10">
      <header className="flex flex-col gap-2">
        {when && <Kicker>{when}</Kicker>}
        <h1 className="font-accent font-bold text-[2.5rem] leading-[0.95] break-words">
          {list.title}
        </h1>
        <p className="flex items-center gap-2 text-pencil">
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
          <p className="pt-1 text-lg leading-snug whitespace-pre-line break-words">
            {list.description}
          </p>
        )}
      </header>

      {list.ended && (
        <p className="px-4 py-3 bg-line/40 border-2 border-ink rounded-sketch-alt text-lg leading-snug">
          {isAdmin
            ? "this list has ended, so it's off friends' home pages. push its date back in settings to keep it going."
            : "this list has ended, so there's nothing more to claim."}
        </p>
      )}
      {isAdmin && <ShareCard list={list} justMade={justMade} />}
      {open && <HowItWorks list={list} />}

      {mine.length > 0 && (
        <p className="px-4 py-2.5 bg-butter/60 border-2 border-ink rounded-sketch-alt text-lg">
          you're getting {mine.length} {mine.length === 1 ? 'thing' : 'things'}
          {mine.some((i) => i.claim?.bought) &&
            ` (${mine.filter((i) => i.claim?.bought).length} bought)`}
        </p>
      )}

      <section className="flex flex-col gap-3">
        <SectionHead
          aside={
            <span className="text-base text-pencil font-sans font-normal">
              {own.length}
            </span>
          }
        >
          {isAdmin ? 'on the list' : `${them} would love`}
        </SectionHead>
        {own.length > 2 && (
          <div className="flex justify-end">
            <SortMenu
              sort={sort}
              onChange={setSort}
              canSeeClaims={list.canClaim}
            />
          </div>
        )}
        {own.length === 0 && (
          <Message>
            {isAdmin
              ? 'nothing yet. add the first thing below.'
              : 'nothing on it yet. check back soon, or suggest an idea below.'}
          </Message>
        )}
        {/* Must haves on top, then everything else, each in the order picked */}
        {musts.length > 0 && (
          <ul aria-label="must haves" className="flex flex-col gap-5 pt-2">
            {musts.map((item) => (
              <ItemRow key={item.id} list={list} item={item} />
            ))}
          </ul>
        )}
        {musts.length > 0 && rest.length > 0 && (
          <Kicker className="pt-1">everything else</Kicker>
        )}
        <ul className="flex flex-col gap-4">
          {rest.map((item) => (
            <ItemRow key={item.id} list={list} item={item} />
          ))}
        </ul>
        {isAdmin && <AddItem list={list} mode="item" />}
      </section>

      {/* Givers' ideas: for the other givers, and the admins only when nothing's a surprise */}
      {((!isAdmin && open) || ideas.length > 0) && (
        <section className="flex flex-col gap-3">
          <SectionHead>ideas from friends</SectionHead>
          <Message>
            {isAdmin
              ? 'things friends thought of. they can claim them too.'
              : list.adminsSee === 'everything'
                ? "got an idea that isn't on the list? add it for everyone."
                : `got an idea that isn't on the list? only other friends will see it, not ${owner}.`}
          </Message>
          <ul className="flex flex-col gap-4">
            {ideas.map((item) => (
              <ItemRow key={item.id} list={list} item={item} />
            ))}
          </ul>
          {!isAdmin && open && <AddItem list={list} mode="idea" />}
        </section>
      )}

      {/* Gifts got off the list, posted so nobody doubles up on them either */}
      {((!isAdmin && open) || extras.length > 0) && (
        <section className="flex flex-col gap-3">
          <SectionHead>gifts not on the list</SectionHead>
          <Message>
            {isAdmin
              ? "things friends got that you didn't list."
              : list.adminsSee === 'everything'
                ? "got something that isn't on the list? post it so nobody gets it too."
                : `got something that isn't on the list? post it so nobody gets it too. ${owner} won't see it.`}
          </Message>
          <ul className="flex flex-col gap-4">
            {extras.map((item) => (
              <ItemRow key={item.id} list={list} item={item} />
            ))}
          </ul>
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
        <p className="font-accent font-bold text-3xl">
          {isNotFound(list.error)
            ? "can't find that list"
            : 'something went wrong'}
        </p>
        <Message>
          {isNotFound(list.error)
            ? "it may have been taken down, or it isn't shared with you."
            : list.error.message}
        </Message>
        <Link to="/wish" className="underline">
          back to your lists
        </Link>
      </div>
    );
  return <ListView list={list.data} justMade={!!made} />;
};

export default ListPage;
