// One thing to put on a list. Paste a link (in the link box, or straight into the name)
// and the shop's page fills in its price, wherever you haven't already, and its name and
// picture, which a new link's own always replace.
import { useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowsRotate,
  faGift,
  faLink,
  faMinus,
  faPlus,
  faSpinner,
  faStar,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { faStar as faStarOutline } from '@fortawesome/free-regular-svg-icons';
import { fetchPreview } from './api';
import { CategoryArt } from './CategoryArt';
import { DetailQuestions } from './DetailQuestions';
import { parseItems } from './parseItems';
import { FadeImg, IconButton } from './ui';
import type { Category, ItemInput } from './types';
import type { FC } from 'react';
import { cn } from '@/utils';

/** Text that's a web address rather than a name: "amazon.com/dp/…", "https://…" */
export const looksLikeLink = (text: string) => {
  const t = text.trim();
  if (t === '' || /\s/.test(t)) return false;
  return (
    /^https?:\/\//i.test(t) ||
    /^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+\/\S*/i.test(t)
  );
};

export type Lookup = 'idle' | 'looking' | 'found' | 'missed';

/**
 * Looks up the item's link once it stops changing, and fills in what's still blank. The
 * name and picture are the link's own, when its page has them, replacing whatever it had:
 * a new link is a new thing. A link it's already looked up (or that the item came with)
 * isn't looked up again.
 */
export const useLinkPreview = (
  item: ItemInput,
  onChange: (next: ItemInput) => void,
): Lookup => {
  const [lookup, setLookup] = useState<Lookup>('idle');
  const looked = useRef(item.url.trim());
  // The item as it is when the answer comes back: typing meanwhile isn't overwritten
  const latest = useRef(item);
  latest.current = item;
  const change = useRef(onChange);
  change.current = onChange;

  const url = item.url.trim();
  useEffect(() => {
    if (url === looked.current || !looksLikeLink(url)) {
      if (url === '') setLookup('idle');
      return;
    }
    let stale = false;
    const timer = window.setTimeout(() => {
      looked.current = url;
      setLookup('looking');
      fetchPreview(url)
        .then((preview) => {
          if (stale) return;
          const now = latest.current;
          // The link stays tidied (Amazon's tracking dropped), and isn't looked up again
          looked.current = preview.url || url;
          change.current({
            ...now,
            url: now.url.trim() === url ? preview.url || now.url : now.url,
            name: preview.name || now.name,
            image: preview.image || now.image,
            price: now.price.trim() || preview.price,
          });
          setLookup(preview.name || preview.image ? 'found' : 'missed');
        })
        .catch(() => !stale && setLookup('missed'));
    }, 450);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [url]);

  return lookup;
};

const MAX_QUANTITY = 99;

/** How many of it: − 1 +, muted at one, which is most things */
export const Quantity: FC<{ value: number; onChange: (n: number) => void }> = ({
  value,
  onChange,
}) => {
  const step =
    'grid place-items-center size-7 rounded-full cursor-pointer disabled:opacity-30 disabled:cursor-default hover:enabled:bg-(--w-chip)';
  return (
    <div
      role="group"
      aria-label="how many"
      className={cn(
        'flex items-center gap-0.5 p-0.5 rounded-full bg-(--w-banner) text-sm leading-none transition-colors',
        value > 1 ? 'text-(--w-ink)' : 'text-(--w-soft)',
      )}
    >
      <button
        type="button"
        aria-label="fewer"
        disabled={value <= 1}
        onClick={() => onChange(value - 1)}
        className={step}
      >
        <FontAwesomeIcon icon={faMinus} className="text-[0.6rem]" />
      </button>
      <span aria-live="polite" className="min-w-8 text-center italic">
        ×{value}
      </span>
      <button
        type="button"
        aria-label="more"
        disabled={value >= MAX_QUANTITY}
        onClick={() => onChange(value + 1)}
        className={step}
      >
        <FontAwesomeIcon icon={faPlus} className="text-[0.6rem]" />
      </button>
    </div>
  );
};

export const ItemFields: FC<{
  item: ItemInput;
  onChange: (item: ItemInput) => void;
  onRemove?: () => void;
  autoFocus?: boolean;
  /** Start with the link, price and note showing */
  open?: boolean;
  placeholder?: string;
  /** Its kind, when it's known (it's been saved): asks that kind's questions */
  category?: Category;
}> = ({ item, onChange, onRemove, autoFocus, open, placeholder, category }) => {
  const [more, setMore] = useState(
    open || item.url !== '' || item.price !== '' || item.note !== '',
  );
  const lookup = useLinkPreview(item, onChange);
  const set = (changes: Partial<ItemInput>) =>
    onChange({ ...item, ...changes });
  const moveToLink = (link: string) => {
    setMore(true);
    set({ name: '', url: link.trim() });
  };
  const field = 'wish-field bg-(--w-banner) py-2 px-3.5 text-base';

  return (
    <div className="flex flex-col gap-2.5 p-3.5 rounded-3xl bg-(--w-card)">
      <div className="flex items-center gap-2.5">
        {/* Tapping its picture swaps to the drawing of its kind and back: the picture's
            kept either way */}
        {item.image && (
          <button
            type="button"
            aria-label={
              item.drawn ? 'show the picture' : 'show the drawing instead'
            }
            title={item.drawn ? 'show the picture' : 'show the drawing instead'}
            onClick={() => set({ drawn: !item.drawn })}
            className="relative shrink-0 cursor-pointer"
          >
            {item.drawn ? (
              <span className="grid place-items-center size-14 rounded-xl bg-(--w-plate) text-(--w-soft)">
                {category ? (
                  <CategoryArt category={category} className="size-9" />
                ) : (
                  <FontAwesomeIcon icon={faGift} />
                )}
              </span>
            ) : (
              <FadeImg
                key={item.image}
                src={item.image}
                alt=""
                referrerPolicy="no-referrer"
                className="size-14 object-cover bg-white rounded-xl"
              />
            )}
            <span className="absolute -top-1.5 -right-1.5 grid place-items-center size-5 rounded-full bg-(--w-ink) text-(--w-cream) text-[9px]">
              <FontAwesomeIcon icon={faArrowsRotate} />
            </span>
          </button>
        )}
        <input
          aria-label="what is it?"
          placeholder={placeholder ?? 'what is it? or paste a link'}
          autoFocus={autoFocus}
          maxLength={1000}
          value={item.name}
          onChange={(e) => {
            // Names are short; a long link being typed waits to move on blur
            const name = e.target.value;
            set({ name: looksLikeLink(name) ? name : name.slice(0, 120) });
          }}
          // A link pasted (or typed) as the name is the link: it goes there and gets
          // looked up, once it's all in
          onPaste={(e) => {
            const pasted = e.clipboardData.getData('text');
            if (item.name.trim() !== '') return;
            if (looksLikeLink(pasted)) {
              e.preventDefault();
              moveToLink(pasted);
              return;
            }
            // An app's share ("Check out this item on Amazon… https://a.co/d/…"): its
            // link goes to the link, and its title (if it gave one) is the name
            const shared = parseItems(pasted);
            if (shared.length === 1 && shared[0].url) {
              e.preventDefault();
              setMore(true);
              set({
                name: shared[0].name,
                url: shared[0].url,
                price: item.price || shared[0].price,
              });
            }
          }}
          onBlur={() => {
            if (looksLikeLink(item.name)) moveToLink(item.name);
          }}
          className="w-full px-1 py-1.5 bg-transparent border-b-[1.5px] border-(--w-chip) text-xl outline-none focus:border-(--w-deep) placeholder:text-(--w-soft)/70"
        />
        {onRemove && (
          <IconButton icon={faXmark} label="remove" onClick={onRemove} />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {/* Must haves go to the top of the list, marked, for everyone */}
        <button
          type="button"
          aria-pressed={item.starred}
          onClick={() => set({ starred: !item.starred })}
          className={cn(
            'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm italic leading-none cursor-pointer transition-colors',
            item.starred
              ? 'bg-(--w-rose) text-(--w-cream)'
              : 'bg-(--w-banner) text-(--w-soft) hover:text-(--w-ink)',
          )}
        >
          <FontAwesomeIcon icon={item.starred ? faStar : faStarOutline} />
          must have
        </button>
        <Quantity
          value={item.quantity ?? 1}
          onChange={(quantity) => set({ quantity })}
        />
      </div>
      {more ? (
        <div className="flex flex-col gap-2 animate-rise">
          <input
            aria-label="link"
            placeholder="link"
            inputMode="url"
            value={item.url}
            onChange={(e) => set({ url: e.target.value })}
            className={field}
          />
          {lookup !== 'idle' && (
            <p
              aria-live="polite"
              className="flex items-center gap-2 px-1 text-sm italic text-(--w-soft)"
            >
              {lookup === 'looking' && (
                <>
                  <FontAwesomeIcon icon={faSpinner} spin />
                  looking…
                </>
              )}
              {lookup === 'found' && 'filled in from the link.'}
              {lookup === 'missed' && "couldn't read that page."}
            </p>
          )}
          <div className="flex gap-2">
            <input
              aria-label="price"
              placeholder="price"
              maxLength={20}
              value={item.price}
              onChange={(e) => set({ price: e.target.value })}
              className={cn(field, 'w-28 shrink-0')}
            />
            <input
              aria-label="note"
              placeholder={category ? 'any note' : 'size, color, any note'}
              maxLength={300}
              value={item.note}
              onChange={(e) => set({ note: e.target.value })}
              className={field}
            />
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setMore(true)}
          className="self-start flex items-center gap-1.5 px-1 text-sm text-(--w-soft) hover:text-(--w-ink) cursor-pointer"
        >
          <FontAwesomeIcon icon={faLink} className="text-xs" />
          add a link, price or note
        </button>
      )}
      {category && (
        <DetailQuestions
          category={category}
          linked={item.url.trim() !== ''}
          details={item.details ?? {}}
          onChange={(details) => set({ details })}
        />
      )}
    </div>
  );
};
