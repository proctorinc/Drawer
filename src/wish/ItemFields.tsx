// One thing to put on a list. Paste a link (in the link box, or straight into the name)
// and the shop's page fills in its name, picture and price, wherever you haven't already.
import { useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faLink,
  faSpinner,
  faStar,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { faStar as faStarOutline } from '@fortawesome/free-regular-svg-icons';
import { fetchPreview } from './api';
import { IconButton, ItemImage } from './ui';
import type { ItemInput } from './types';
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

type Lookup = 'idle' | 'looking' | 'found' | 'missed';

/**
 * Looks up the item's link once it stops changing, and fills in what's still blank. A
 * link it's already looked up (or that the item came with) isn't looked up again.
 */
const useLinkPreview = (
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
            name: now.name.trim() || preview.name,
            image: now.image || preview.image,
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

export const ItemFields: FC<{
  item: ItemInput;
  onChange: (item: ItemInput) => void;
  onRemove?: () => void;
  autoFocus?: boolean;
  /** Start with the link, price and note showing */
  open?: boolean;
  placeholder?: string;
}> = ({ item, onChange, onRemove, autoFocus, open, placeholder }) => {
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
  const field =
    'w-full px-3 py-2 bg-white border-2 border-ink rounded-sketch-alt text-lg outline-none focus:bg-butter/30 placeholder:text-pencil/60';

  return (
    <div className="flex flex-col gap-2 p-3 bg-white border-2 border-ink rounded-sketch">
      <div className="flex items-center gap-2">
        {item.image && (
          <span className="relative shrink-0">
            <ItemImage src={item.image} className="size-14" />
            <button
              type="button"
              aria-label="remove the picture"
              title="remove the picture"
              onClick={() => set({ image: '' })}
              className="absolute -top-1.5 -right-1.5 grid place-items-center size-5 bg-white border-[1.5px] border-ink rounded-full text-[10px] cursor-pointer"
            >
              <FontAwesomeIcon icon={faXmark} />
            </button>
          </span>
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
            if (item.name.trim() === '' && looksLikeLink(pasted)) {
              e.preventDefault();
              moveToLink(pasted);
            }
          }}
          onBlur={() => {
            if (looksLikeLink(item.name)) moveToLink(item.name);
          }}
          className={cn(
            field,
            'border-0 border-b-2 rounded-none px-1 text-xl bg-transparent',
          )}
        />
        {onRemove && (
          <IconButton icon={faXmark} label="remove" onClick={onRemove} />
        )}
      </div>
      {/* Must haves go to the top of the list, marked, for everyone */}
      <button
        type="button"
        aria-pressed={item.starred}
        onClick={() => set({ starred: !item.starred })}
        className={cn(
          'press self-start flex items-center gap-1.5 px-3 py-1 font-accent font-bold text-base leading-none border-2 border-ink rounded-full shadow-pencil-sm cursor-pointer',
          item.starred ? 'bg-gold' : 'bg-white hover:bg-gold-light',
        )}
      >
        <FontAwesomeIcon icon={item.starred ? faStar : faStarOutline} />
        must have
      </button>
      {more ? (
        <div className="flex flex-col gap-2 animate-rise">
          <input
            aria-label="link"
            placeholder="paste a link to fill this in"
            inputMode="url"
            value={item.url}
            onChange={(e) => set({ url: e.target.value })}
            className={field}
          />
          {lookup !== 'idle' && (
            <p
              aria-live="polite"
              className="flex items-center gap-2 px-1 text-sm text-pencil"
            >
              {lookup === 'looking' && (
                <>
                  <FontAwesomeIcon icon={faSpinner} spin />
                  looking at that page…
                </>
              )}
              {lookup === 'found' &&
                'filled in from the link. change anything.'}
              {lookup === 'missed' &&
                "that shop didn't share its details. fill them in yourself."}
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
              placeholder="size, color, any note"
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
          className="self-start flex items-center gap-1.5 px-1 text-pencil hover:text-ink cursor-pointer"
        >
          <FontAwesomeIcon icon={faLink} className="text-xs" />
          add a link, price or note
        </button>
      )}
    </div>
  );
};
