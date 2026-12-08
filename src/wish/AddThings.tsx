// Adding things, as quick as typing: tap to open a sheet, then type or paste anything — a
// list from a text, a note full of links, one thing. It splits into things as you go,
// looks up each link's name, picture and price. Anything without a link waits for its
// picture until it's added (the server's backfill finds one), so typing costs no image
// searches. Tap a link's picture to leave it off; tap the star for a must have; then add
// them all.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faGift,
  faPlus,
  faSpinner,
  faStar,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { faStar as faStarOutline } from '@fortawesome/free-regular-svg-icons';
import { fetchPreview } from './api';
import { useSheetParam } from './sheetParam';
import { parseItems } from './parseItems';
import {
  Button,
  FadeImg,
  IconButton,
  PlusIcon,
  Sheet,
  useConfirm,
  useSheet,
} from './ui';
import { PETAL } from './brand';
import type { ParsedItem } from './parseItems';
import type { ItemInput } from './types';
import type { FC, ReactNode } from 'react';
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

/** Words that name a shop's departments, not a thing (preview.go's departmentWords) */
const DEPARTMENT_WORDS = new Set(
  (
    'men mens women womens kid kids boys girls baby unisex road trail running shoes shoe ' +
    'clothing apparel accessories sale new arrivals shop all collections products product ' +
    'category en us and the outdoor gear footwear sneakers hiking walking lifestyle'
  ).split(' '),
);

/**
 * A name read off a link's path, for when the preview can't be had (preview.go's
 * nameFromLink, which also adds a maker's name and the link's color):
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
        // A page's ending, and Costco's ".product.<id>" before it (preview.go's nameFromLink)
        .replace(/(\.product\.\d+)?\.(html?|php|aspx?|jsp|p)$/i, '')
        .replace(/[-_+]+/g, ' ')
        .trim(),
    )
    // The words, not ids; the last part with them is the thing, and those before it
    // the shop's departments (dyson.com/vacuum-cleaners/cordless/v15/detect-yellow,
    // hoka.com/en/us/mens-road/clifton-9)
    .filter(
      (seg) =>
        /[a-z]{3,}.*\s.*([a-z]{2,}|\d)/i.test(seg) &&
        !seg
          .toLowerCase()
          .split(/\s+/)
          .every((w) => DEPARTMENT_WORDS.has(w)),
    )
    .at(-1)
    // A product id on the end: Sephora's "… p420652"
    ?.replace(/\s+[a-z]{0,3}\d{5,}$/i, '')
    // A word said twice: Zappos's "hoka-clifton-9-black-black"
    .replace(/\b(\w+)(\s+\1\b)+/gi, '$1');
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

/**
 * A searched-for picture that only stands in for the thing: one for a thing with a link
 * was searched for by its shop's own product name, so it's the very thing, not a likeness
 */
export const isStandIn = (item: { image: string; url: string }) =>
  isSearchPicture(item.image) && !item.url.trim();

/**
 * Over a stand-in, a faint wash of the flower's petal color rising from the bottom, gone
 * by halfway: enough to tell it from a picture of the thing itself
 */
export const STAND_IN_WASH = `linear-gradient(to top, ${PETAL}40, ${PETAL}00 50%)`;

// ---- looking things up ----

/** What's been found for one thing from its link's page */
type Found = {
  looking: boolean;
  url?: string;
  name?: string;
  price?: string;
  /** The link's own picture */
  images: Array<string>;
};

const NOT_FOUND: Found = { looking: true, images: [] };

const LOOKUPS_AT_ONCE = 4;

/**
 * Looks up each link once its line has settled. A few at a time, so a pasted list of 30
 * doesn't fire 30 at once. Things without a link aren't looked up at all.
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

  // Wait for typing to pause, so a half-pasted link isn't looked up
  const [settled, setSettled] = useState(items);
  useEffect(() => {
    const t = window.setTimeout(() => setSettled(items), 550);
    return () => window.clearTimeout(t);
  }, [items]);

  useEffect(() => {
    for (const item of settled) {
      if (!item.url || started.current.has(item.key)) continue;
      started.current.add(item.key);
      set(item.key, { looking: true });
      queue.current.push(async () => {
        let name = item.name;
        // preview.go reads the link's words when the page says nothing useful
        const preview = await fetchPreview(item.url).catch(() => null);
        if (preview) {
          name ||= preview.name;
          set(item.key, {
            url: preview.url || item.url,
            name: preview.name,
            price: preview.price,
            images: preview.image ? [preview.image] : [],
          });
        }
        // The preview didn't come back: the link still names it
        if (!name) {
          name = nameFromLink(item.url);
          if (name) set(item.key, { name });
        }
        set(item.key, { looking: false });
      });
    }
    pump();
  }, [settled, set, pump]);

  return found;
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
}> = ({ item, found, edit, onEdit }) => {
  const images = found?.images ?? [];
  const pick = edit.pick ?? 0;
  // Past the last picture is none, then round again
  const image = pick < images.length ? images[pick] : '';
  const name = edit.name ?? (item.name || found?.name || '');
  const starred = edit.starred ?? item.starred;
  const price = item.price || found?.price;
  const looking = found?.looking ?? !!item.url;
  const host = item.url ? hostOf(found?.url || item.url) : '';
  const [broken, setBroken] = useState<Set<string>>(new Set());
  // Its answers read off the line, as a giver would see them
  const said = (['size', 'color', 'exact'] as const).flatMap((key) => {
    const answer = item.details[key];
    return answer ? [key === 'size' ? `size ${answer}` : answer] : [];
  });

  // The link's picture, or none
  const nextPicture = () => {
    if (images.length === 0) return;
    onEdit({ pick: (pick + 1) % (images.length + 1) });
  };

  return (
    <li className="flex items-center gap-3 py-2 animate-rise">
      <button
        type="button"
        onClick={nextPicture}
        disabled={images.length === 0}
        aria-label={image ? 'no picture' : 'picture'}
        title={
          image ? 'no picture' : images.length ? 'use the picture' : undefined
        }
        className={cn(
          'relative grid place-items-center shrink-0 size-14 overflow-hidden rounded-2xl bg-(--w-plate) text-(--w-soft)',
          images.length > 0 && 'cursor-pointer',
        )}
      >
        {image && !broken.has(image) ? (
          <FadeImg
            key={image}
            src={image}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setBroken((b) => new Set(b).add(image))}
            className="size-full object-cover bg-white"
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
        {(host ||
          price ||
          item.note ||
          item.quantity > 1 ||
          said.length > 0) && (
          <p className="truncate text-sm text-(--w-soft)">
            {[
              item.quantity > 1 && `×${item.quantity}`,
              host,
              price,
              ...said,
              item.note,
            ]
              .filter(Boolean)
              .join(' · ')}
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
          starred ? 'text-(--w-rose)' : 'text-(--w-line) hover:text-(--w-soft)',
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

/** Text typed or pasted somewhere else, waiting for its sheet to open with it (by sheet key) */
const seeds = new Map<string, string>();

/** Opens with this already in its box: the empty list's own box hands over what went in */
export const seedAddThings = (sheet: string, text: string) =>
  seeds.set(sheet, text);

const AddThingsSheet: FC<{
  /** Its key in the URL, for what was handed over to start with */
  sheetKey: string;
  heading: string;
  placeholder: string;
  /** "add 3 things", for the button */
  submitLabel: (count: number) => string;
  /** A line under the heading: who'll see what's added, say */
  notice?: ReactNode;
  /** The button before anything's typed */
  emptyLabel: string;
  /** The submit button's icon, once something's typed */
  icon: IconDefinition;
  plus?: boolean;
  busy?: boolean;
  error?: string;
  /** Added: it slides away, then closes */
  done?: boolean;
  onAdd: (items: Array<ItemInput>) => void;
  onClose: () => void;
}> = ({
  sheetKey,
  heading,
  placeholder,
  submitLabel,
  notice,
  emptyLabel,
  icon,
  plus,
  busy,
  error,
  done,
  onAdd,
  onClose,
}) => {
  const confirm = useConfirm();
  const [text, setText] = useState(() => {
    const seed = seeds.get(sheetKey) ?? '';
    seeds.delete(sheetKey);
    return seed;
  });
  const [edits, setEdits] = useState<Partial<Record<string, Edit>>>({});
  const [finishing, setFinishing] = useState(false);
  const parsed = useMemo(() => parseItems(text), [text]);
  const found = useLookups(parsed);
  const rows = parsed.filter((item) => !edits[item.key]?.removed);
  // A row is the line it came from, not its words: typing on a line changes its words
  // (and its key) every letter, and the row should stay put, not rise in again
  const slot = new Map(parsed.map((item, i) => [item.key, i]));
  const pending = rows.filter(
    (item) => found[item.key]?.looking ?? !!item.url,
  ).length;
  const box = useRef<HTMLTextAreaElement>(null);

  // Handed something to start with: carry on typing after it
  useEffect(() => {
    const el = box.current;
    if (el && el.value) el.setSelectionRange(el.value.length, el.value.length);
  }, []);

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
        quantity: item.quantity,
        // Its size, color, and that very one or not, read off the line
        details: item.details,
        // Its link had a picture, and the one picked (or none) is the choice. Anything
        // else gets one from the server's backfill once it's added
        pictureChosen: images.length > 0,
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

  // Things typed and not added yet are asked about before they're dropped; added (or
  // taken away by the browser's back button), it just goes
  const sheet = useSheet({
    onClose,
    done,
    canLeave: () =>
      parseItems(box.current?.value ?? '').length === 0 ||
      confirm({
        title: 'leave without adding these?',
        confirmLabel: 'leave',
        cancelLabel: 'keep adding',
      }),
  });

  // The box grows with what's in it, up to a point, then the list below gets the room
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, rows.length > 0 ? 160 : 280)}px`;
  }, [text, rows.length]);

  const count = rows.length;
  return (
    <Sheet
      sheet={sheet}
      labelledBy="wish-add-title"
      className="sm:max-w-lg bg-(--w-card)"
    >
      <div className="flex items-center gap-2 pl-5 pr-14 pt-8 sm:pt-4 pb-0">
        <h2 id="wish-add-title" className="flex-1 text-2xl leading-tight">
          {heading}
        </h2>
      </div>
      {notice && <div className="px-5 pt-2">{notice}</div>}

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
                key={slot.get(item.key)}
                item={item}
                found={found[item.key]}
                edit={edits[item.key] ?? {}}
                onEdit={(e) => edit(item.key, e)}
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
          icon={count > 0 ? icon : undefined}
          plus={plus}
        >
          {finishing
            ? 'finishing up…'
            : count === 0
              ? emptyLabel
              : submitLabel(count)}
        </Button>
      </div>
    </Sheet>
  );
};

/**
 * The way in: looks like a box to type in, opens the sheet. `onAdd` resolving closes it;
 * throwing keeps it open with the error.
 */
export const AddThings: FC<{
  /** Its sheet's key in the URL (?sheet=…), so the back button closes it */
  sheet: string;
  label: string;
  icon?: IconDefinition;
  /** A small plus before the icon (+ present): adding one of these */
  plus?: boolean;
  heading?: string;
  placeholder?: string;
  submitLabel?: (count: number) => string;
  /** A line under the sheet's heading: who'll see what's added, say */
  notice?: ReactNode;
  /** The sheet's button before anything's typed */
  emptyLabel?: string;
  onAdd: (items: Array<ItemInput>) => Promise<unknown> | void;
  /** Ink for the page's main thing to do; soft for a side one */
  variant?: 'primary' | 'soft';
  /**
   * A small round button floating in the corner instead, just its icon, like the home
   * page's "new": in thumb's reach on a phone, out of the way on a wide screen
   */
  floating?: boolean;
  /** No way in of its own, for now: something else opens its sheet (by its URL key) */
  buttonless?: boolean;
  className?: string;
}> = ({
  sheet,
  floating,
  buttonless,
  label,
  heading = 'add things',
  placeholder = 'cozy socks\na good cookbook $30\nhttps://…',
  submitLabel = (n) => (n === 1 ? 'add it' : `add ${n} things`),
  notice,
  emptyLabel = 'add things',
  onAdd,
  icon = faPlus,
  plus,
  variant = 'soft',
  className,
}) => {
  const open = useSheetParam(sheet);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const start = () => {
    setError(undefined);
    setDone(false);
    open.open();
  };
  return (
    <>
      {buttonless ? null : floating ? (
        <button
          type="button"
          aria-label={label}
          onClick={start}
          className="wish-fab wish-press fixed right-4 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-20 flex items-center justify-center h-15 px-5 rounded-full bg-(--w-ink) text-(--w-cream) text-lg shadow-lg transition-colors duration-200 hover:bg-[#463d36]"
        >
          {plus ? (
            <PlusIcon icon={icon} className="text-xl" />
          ) : (
            <FontAwesomeIcon icon={icon} className="text-xl" />
          )}
        </button>
      ) : (
        <Button
          variant={variant}
          icon={icon}
          plus={plus}
          onClick={start}
          // Across a phone; on a wide screen, just as big as it needs
          className={cn('w-full sm:w-auto sm:self-start sm:px-10', className)}
        >
          {label}
        </Button>
      )}
      {open.shown && (
        <AddThingsSheet
          sheetKey={sheet}
          heading={heading}
          placeholder={placeholder}
          submitLabel={submitLabel}
          notice={notice}
          emptyLabel={emptyLabel}
          icon={plus ? icon : faPlus}
          plus={plus}
          busy={busy}
          error={error}
          done={done || open.gone}
          onClose={() => {
            open.closed();
            // Ready to start fresh, however it comes back (the forward button, say)
            setError(undefined);
            setDone(false);
          }}
          onAdd={async (items) => {
            setBusy(true);
            setError(undefined);
            try {
              await onAdd(items);
              setDone(true);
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
