// Adding things, as quick as typing: tap to open a sheet, then type or paste anything — a
// list from a text, a note full of links, one thing. It splits into things as you go,
// looks up each link's name, picture and price, and finds a picture for anything without
// one. Tap a picture for another; tap the star for a must have; then add them all.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faGift,
  faPlus,
  faSpinner,
  faStar,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { faStar as faStarOutline } from '@fortawesome/free-regular-svg-icons';
import { fetchImages, fetchPreview } from './api';
import { parseItems } from './parseItems';
import { Button, IconButton, useConfirm } from './ui';
import type { ParsedItem } from './parseItems';
import type { ItemInput } from './types';
import type { FC } from 'react';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { cn } from '@/utils';

/** "amazon.com", for a link with no name yet */
export const hostOf = (url: string) => {
  try {
    return new URL(
      url.includes('://') ? url : `https://${url}`,
    ).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

/**
 * A name read off a link's path, for a shop that won't share its page:
 * rei.com/product/220359/rei-co-op-flash-22-pack → "rei co op flash 22 pack"
 */
export const nameFromLink = (url: string) => {
  let path: string;
  try {
    path = new URL(url.includes('://') ? url : `https://${url}`).pathname;
  } catch {
    return '';
  }
  const words = path
    .split('/')
    .map((seg) =>
      decodeURIComponent(seg)
        .replace(/\.(html?|php|aspx?)$/i, '')
        .replace(/[-_+]+/g, ' ')
        .trim(),
    )
    // The words, not ids: the segment with the most letters, with a few of them
    .filter((seg) => /[a-z]{3,}.*\s.*[a-z]{2,}/i.test(seg))
    .sort((a, b) => b.length - a.length)[0];
  return words ? words.toLowerCase().slice(0, 120) : '';
};

/**
 * A picture the image search found, rather than the shop's own: a look at the kind of
 * thing, not the thing itself, so it's shown faded (images.go's search hosts)
 */
export const isSearchPicture = (image: string) => {
  try {
    return SEARCH_HOSTS.has(new URL(image).hostname);
  } catch {
    return false;
  }
};
const SEARCH_HOSTS = new Set(['api.openverse.org', 'imgs.search.brave.com']);

/** How a search picture shows: see-through, washed into the plate under it */
export const SEARCH_PICTURE = 'opacity-35 mix-blend-multiply';

// ---- looking things up ----

/** What's been found for one thing: from its link's page, and pictures from a search */
type Found = {
  looking: boolean;
  url?: string;
  name?: string;
  price?: string;
  /** The link's own picture, then the search's */
  images: Array<string>;
  searched: boolean;
};

const NOT_FOUND: Found = { looking: true, images: [], searched: false };

const LOOKUPS_AT_ONCE = 4;

/**
 * Looks up each thing once its line has settled: its link's page first, then a picture
 * search if that gave none. A few at a time, so a pasted list of 30 doesn't fire 30 at once.
 */
const useLookups = (items: Array<ParsedItem>) => {
  const [found, setFound] = useState<Partial<Record<string, Found>>>({});
  const started = useRef(new Set<string>());
  const queue = useRef<Array<() => Promise<void>>>([]);
  const running = useRef(0);

  const set = useCallback(
    (key: string, changes: Partial<Found>) =>
      setFound((f) => ({
        ...f,
        [key]: { ...NOT_FOUND, ...f[key], ...changes },
      })),
    [],
  );

  const pump = useCallback(() => {
    while (running.current < LOOKUPS_AT_ONCE && queue.current.length) {
      const job = queue.current.shift()!;
      running.current++;
      void job().finally(() => {
        running.current--;
        pump();
      });
    }
  }, []);

  const search = useCallback(
    async (key: string, q: string) => {
      set(key, { searched: true });
      const images = await fetchImages(q).catch(() => []);
      setFound((f) => ({
        ...f,
        [key]: {
          ...NOT_FOUND,
          ...f[key],
          images: [...(f[key]?.images ?? []), ...images],
        },
      }));
    },
    [set],
  );

  // Wait for typing to pause, so "dino", "dinos", "dinosaur" aren't each looked up
  const [settled, setSettled] = useState(items);
  useEffect(() => {
    const t = window.setTimeout(() => setSettled(items), 550);
    return () => window.clearTimeout(t);
  }, [items]);

  useEffect(() => {
    for (const item of settled) {
      if (started.current.has(item.key)) continue;
      started.current.add(item.key);
      set(item.key, { looking: true });
      queue.current.push(async () => {
        let name = item.name;
        let image = '';
        if (item.url) {
          const preview = await fetchPreview(item.url).catch(() => null);
          // A page with no picture and no price is the shop's front door talking
          // ("Patagonia Outdoor Clothing & Gear"): the link's own words say more
          if (
            preview &&
            !preview.image &&
            !preview.price &&
            nameFromLink(item.url)
          )
            preview.name = '';
          if (preview) {
            name ||= preview.name;
            image = preview.image;
            set(item.key, {
              url: preview.url || item.url,
              name: preview.name,
              price: preview.price,
              images: image ? [image] : [],
            });
          }
          // A shop that wouldn't say (REI, Amazon often) still names it in its link
          if (!name) {
            name = nameFromLink(item.url);
            if (name) set(item.key, { name });
          }
        }
        if (!image && name) await search(item.key, name);
        set(item.key, { looking: false });
      });
    }
    pump();
  }, [settled, set, search, pump]);

  /** More pictures for something that came with its own */
  const searchMore = (key: string, q: string) => {
    if (found[key]?.searched || !q) return;
    void search(key, q);
  };

  return { found, searchMore };
};

// ---- one thing, as it'll be added ----

/** What you've changed about a thing in the sheet */
type Edit = {
  name?: string;
  starred?: boolean;
  removed?: boolean;
  pick?: number;
};

const Row: FC<{
  item: ParsedItem;
  found?: Found;
  edit: Edit;
  onEdit: (edit: Edit) => void;
  onMorePictures: () => void;
}> = ({ item, found, edit, onEdit, onMorePictures }) => {
  const images = found?.images ?? [];
  const pick = edit.pick ?? 0;
  // Past the last picture is none, then round again
  const image = pick < images.length ? images[pick] : '';
  const name = edit.name ?? (item.name || found?.name || '');
  const starred = edit.starred ?? item.starred;
  const price = item.price || found?.price;
  const looking = found?.looking ?? true;
  const host = item.url ? hostOf(found?.url || item.url) : '';
  const [broken, setBroken] = useState<Set<string>>(new Set());

  const nextPicture = () => {
    onMorePictures();
    onEdit({
      pick: images.length === 0 ? 0 : (pick + 1) % (images.length + 1),
    });
  };

  return (
    <li className="flex items-center gap-3 py-2 animate-rise">
      <button
        type="button"
        onClick={nextPicture}
        aria-label={image ? 'another picture' : 'find a picture'}
        title={image ? 'another picture' : 'find a picture'}
        className="relative grid place-items-center shrink-0 size-14 overflow-hidden rounded-2xl bg-(--w-plate) text-(--w-soft) cursor-pointer"
      >
        {image && !broken.has(image) ? (
          <img
            src={image}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setBroken((b) => new Set(b).add(image))}
            className={cn(
              'size-full object-cover',
              isSearchPicture(image) ? SEARCH_PICTURE : 'bg-white',
            )}
          />
        ) : looking ? (
          <FontAwesomeIcon icon={faSpinner} spin />
        ) : (
          <FontAwesomeIcon icon={faGift} />
        )}
        {images.length > 1 && image && pick > 0 && (
          <span className="absolute bottom-0.5 right-0.5 px-1 rounded-full bg-(--w-ink)/70 text-(--w-cream) text-[10px] leading-tight">
            {pick + 1}/{images.length}
          </span>
        )}
      </button>
      <div className="flex-1 min-w-0">
        <input
          aria-label="name"
          value={name}
          maxLength={120}
          placeholder={looking ? 'looking it up…' : host || 'what is it?'}
          onChange={(e) => onEdit({ name: e.target.value })}
          className="w-full bg-transparent text-lg leading-tight outline-none placeholder:text-(--w-soft)/70 focus:underline decoration-(--w-line) underline-offset-4"
        />
        {(host || price || item.note) && (
          <p className="truncate text-sm text-(--w-soft)">
            {[host, price, item.note].filter(Boolean).join(' · ')}
          </p>
        )}
      </div>
      <button
        type="button"
        aria-pressed={starred}
        aria-label="must have"
        title="must have"
        onClick={() => onEdit({ starred: !starred })}
        className={cn(
          'grid place-items-center shrink-0 size-9 rounded-full cursor-pointer transition-colors',
          starred ? 'text-[#c99a1e]' : 'text-(--w-line) hover:text-(--w-soft)',
        )}
      >
        <FontAwesomeIcon icon={starred ? faStar : faStarOutline} />
      </button>
      <IconButton
        icon={faXmark}
        label="leave this one out"
        onClick={() => onEdit({ removed: true })}
        className="size-8 bg-transparent text-(--w-soft)"
      />
    </li>
  );
};

// ---- the sheet ----

const AddThingsSheet: FC<{
  heading: string;
  placeholder: string;
  /** "add 3 things", for the button */
  submitLabel: (count: number) => string;
  busy?: boolean;
  error?: string;
  onAdd: (items: Array<ItemInput>) => void;
  onClose: () => void;
}> = ({ heading, placeholder, submitLabel, busy, error, onAdd, onClose }) => {
  const confirm = useConfirm();
  const [text, setText] = useState('');
  const [edits, setEdits] = useState<Partial<Record<string, Edit>>>({});
  const [finishing, setFinishing] = useState(false);
  const parsed = useMemo(() => parseItems(text), [text]);
  const { found, searchMore } = useLookups(parsed);
  const rows = parsed.filter((item) => !edits[item.key]?.removed);
  const pending = rows.filter(
    (item) => found[item.key]?.looking ?? true,
  ).length;
  const box = useRef<HTMLTextAreaElement>(null);

  const edit = (key: string, changes: Edit) =>
    setEdits((e) => ({ ...e, [key]: { ...e[key], ...changes } }));

  const items = (): Array<ItemInput> =>
    rows.map((item) => {
      const f = found[item.key];
      const e = edits[item.key] ?? {};
      const images = f?.images ?? [];
      const pick = e.pick ?? 0;
      const url = f?.url || item.url;
      return {
        name: (
          e.name ??
          (item.name || f?.name || (url ? `something from ${hostOf(url)}` : ''))
        )
          .trim()
          .slice(0, 120),
        url,
        image: pick < images.length ? images[pick] : '',
        price: (item.price || f?.price || '').slice(0, 20),
        note: item.note.slice(0, 300),
        starred: e.starred ?? item.starred,
      };
    });

  const add = () => {
    if (rows.length === 0 || busy) return;
    // Links still being looked up get a moment to come back with their names
    if (pending > 0 && !finishing) {
      setFinishing(true);
      return;
    }
    setFinishing(false);
    onAdd(items().filter((i) => i.name));
  };

  useEffect(() => {
    if (finishing && pending === 0) add();
  }, [finishing, pending]);

  const close = useCallback(async () => {
    if (
      parseItems(box.current?.value ?? '').length > 0 &&
      !(await confirm({
        title: 'leave without adding these?',
        confirmLabel: 'leave',
        cancelLabel: 'keep adding',
      }))
    )
      return;
    onClose();
  }, [confirm, onClose]);

  // The page behind stays put; Escape closes
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('[role=alertdialog]'))
        void close();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [close]);

  // The box grows with what's in it, up to a point, then the list below gets the room
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, rows.length > 0 ? 160 : 280)}px`;
  }, [text, rows.length]);

  const count = rows.length;
  return createPortal(
    <div
      className="fixed inset-0 z-40 flex items-end sm:items-center justify-center sm:p-4"
      style={{ backgroundColor: 'rgb(43 37 32 / 0.4)' }}
      onClick={() => void close()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        onClick={(e) => e.stopPropagation()}
        className="flex flex-col w-full sm:max-w-lg max-h-[92svh] rounded-t-3xl sm:rounded-3xl bg-(--w-card) text-(--w-ink) shadow-2xl animate-rise"
      >
        <div className="flex items-center gap-2 pl-5 pr-3 pt-4 pb-0">
          <h2 className="flex-1 text-2xl leading-tight">{heading}</h2>
          <IconButton
            icon={faXmark}
            label="close"
            onClick={() => void close()}
          />
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-5 pt-1 pb-2">
          <textarea
            ref={box}
            autoFocus
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                add();
              }
            }}
            placeholder={placeholder}
            className="w-full px-4 py-3 rounded-2xl bg-(--w-plate) text-lg leading-snug outline-none resize-none placeholder:text-(--w-soft)/80 focus:ring-2 focus:ring-(--w-line)"
          />
          {count === 0 ? (
            <p className="px-1 pt-2 text-sm text-(--w-soft)">
              one per line, or paste a list.
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-(--w-plate) pt-1">
              {rows.map((item) => (
                <Row
                  key={item.key}
                  item={item}
                  found={found[item.key]}
                  edit={edits[item.key] ?? {}}
                  onEdit={(e) => edit(item.key, e)}
                  onMorePictures={() =>
                    searchMore(
                      item.key,
                      edits[item.key]?.name ??
                        (item.name || found[item.key]?.name || ''),
                    )
                  }
                />
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-col gap-2 px-5 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {error && <p className="px-1 text-sm text-[#a33]">{error}</p>}
          <Button
            className="w-full"
            disabled={count === 0 || busy}
            busy={busy || finishing}
            onClick={add}
            icon={count > 0 ? faPlus : undefined}
          >
            {finishing
              ? 'finishing up…'
              : count === 0
                ? 'add things'
                : submitLabel(count)}
          </Button>
        </div>
      </div>
    </div>,
    document.querySelector('.wish-theme') ?? document.body,
  );
};

/**
 * The way in: looks like a box to type in, opens the sheet. `onAdd` resolving closes it;
 * throwing keeps it open with the error.
 */
export const AddThings: FC<{
  label: string;
  icon?: IconDefinition;
  heading?: string;
  placeholder?: string;
  submitLabel?: (count: number) => string;
  onAdd: (items: Array<ItemInput>) => Promise<unknown> | void;
  className?: string;
}> = ({
  label,
  heading = 'add things',
  placeholder = 'cozy socks\na good cookbook $30\nhttps://…',
  submitLabel = (n) => (n === 1 ? 'add it' : `add ${n} things`),
  onAdd,
  icon = faPlus,
  className,
}) => {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(undefined);
          setOpen(true);
        }}
        className={cn(
          'flex items-center gap-3 w-full px-4 py-3.5 rounded-2xl text-left text-lg text-(--w-soft) bg-(--w-card) border-[1.5px] border-dashed border-(--w-line) cursor-pointer transition-colors hover:text-(--w-ink) hover:border-(--w-soft)',
          className,
        )}
      >
        <FontAwesomeIcon icon={icon} className="text-base" />
        {label}
      </button>
      {open && (
        <AddThingsSheet
          heading={heading}
          placeholder={placeholder}
          submitLabel={submitLabel}
          busy={busy}
          error={error}
          onClose={() => setOpen(false)}
          onAdd={async (items) => {
            setBusy(true);
            setError(undefined);
            try {
              await onAdd(items);
              setOpen(false);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        />
      )}
    </>
  );
};

/**
 * Things picked so far, before there's a list to put them on (the walkthrough's last
 * step): each a line you can star or drop, and the way in to add more
 */
export const PickedThings: FC<{
  items: Array<ItemInput>;
  onChange: (items: Array<ItemInput>) => void;
  label?: string;
}> = ({ items, onChange, label }) => {
  const set = (i: number, changes: Partial<ItemInput>) =>
    onChange(items.map((it, j) => (j === i ? { ...it, ...changes } : it)));
  return (
    <div className="flex flex-col gap-3">
      {items.length > 0 && (
        <ul className="flex flex-col divide-y divide-(--w-plate) px-4 py-1 rounded-2xl bg-(--w-card)">
          {items.map((item, i) => (
            <li key={i} className="flex items-center gap-3 py-2 animate-rise">
              <span className="grid place-items-center shrink-0 size-12 overflow-hidden rounded-xl bg-(--w-plate) text-(--w-soft)">
                {item.image ? (
                  <img
                    src={item.image}
                    alt=""
                    referrerPolicy="no-referrer"
                    className={cn(
                      'size-full object-cover',
                      isSearchPicture(item.image) ? SEARCH_PICTURE : 'bg-white',
                    )}
                  />
                ) : (
                  <FontAwesomeIcon icon={faGift} />
                )}
              </span>
              <div className="flex-1 min-w-0">
                <p className="truncate text-lg leading-tight">{item.name}</p>
                {(item.url || item.price || item.note) && (
                  <p className="truncate text-sm text-(--w-soft)">
                    {[item.url && hostOf(item.url), item.price, item.note]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-pressed={item.starred}
                aria-label="must have"
                title="must have"
                onClick={() => set(i, { starred: !item.starred })}
                className={cn(
                  'grid place-items-center shrink-0 size-9 rounded-full cursor-pointer transition-colors',
                  item.starred
                    ? 'text-[#c99a1e]'
                    : 'text-(--w-line) hover:text-(--w-soft)',
                )}
              >
                <FontAwesomeIcon icon={item.starred ? faStar : faStarOutline} />
              </button>
              <IconButton
                icon={faXmark}
                label="remove"
                onClick={() => onChange(items.filter((_, j) => j !== i))}
                className="size-8 bg-transparent text-(--w-soft)"
              />
            </li>
          ))}
        </ul>
      )}
      <AddThings
        label={label ?? (items.length ? 'add more' : 'add things')}
        onAdd={(added) => onChange([...items, ...added])}
      />
    </div>
  );
};
