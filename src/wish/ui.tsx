// Wishlist's small parts, in its own soft boutique style: Fraunces in its soft cut,
// rounded cards in the occasion's colors (the --w-* variables in styles.css), ink pills
// for what you press. Nothing here is the Daily Doodle's.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faCheck,
  faChevronRight,
  faLinkSlash,
  faSpinner,
  faTriangleExclamation,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { MARK } from './brand';
import { calm } from './motion';
import * as sound from './sound';
import { storeIcon } from './stores';
import type { Store } from './stores';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import type {
  ButtonHTMLAttributes,
  CSSProperties,
  FC,
  ImgHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  Ref,
} from 'react';
import type { User } from '@/api/Api';
import { cn } from '@/utils';

type Person = Pick<User, 'id' | 'username' | 'fullName'>;

// ---- names ----

/** Someone's name as Wishlist shows it: their full name, or their username before they've given one */
export const displayName = (user: Pick<User, 'username' | 'fullName'>) =>
  user.fullName?.trim() || user.username;

/** Just their first name, for sentences: "Ann's getting it" */
export const firstName = (user: Pick<User, 'username' | 'fullName'>) =>
  user.fullName?.trim().split(/\s+/)[0] || user.username;

/** "Ann", "Ann & Dee", "Ann, Bo & Dee", by first name */
export const names = (users: Array<Pick<User, 'username' | 'fullName'>>) => {
  const list = users.map(firstName);
  if (list.length <= 1) return list.join('');
  return `${list.slice(0, -1).join(', ')} & ${list[list.length - 1]}`;
};

/** "AL" from "Ann Lee"; "A" from a username */
const initials = (user: Pick<User, 'username' | 'fullName'>) => {
  const words = (user.fullName?.trim() || '').split(/\s+/).filter(Boolean);
  if (words.length >= 2)
    return (words[0][0] + words[words.length - 1][0]).toUpperCase();
  return ((words[0]?.[0] ?? user.username.charAt(0)) || '?').toUpperCase();
};

// Muted, earthy colors that sit with every occasion's tint; each person keeps one
const AVATAR_COLORS = [
  '#b5705a',
  '#6f8a5c',
  '#5f789c',
  '#9a6f95',
  '#a9843f',
  '#5b8a82',
  '#8c6b5e',
  '#7a6fa8',
];

const colorFor = (id: string) => {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
};

const AVATAR_SIZES = {
  xs: 'size-5 text-[0.55rem]',
  sm: 'size-6 text-[0.62rem]',
  md: 'size-8 text-xs',
  lg: 'size-11 text-base',
} as const;

/** Someone's initials on their own color: Wishlist's face for a person */
export const Avatar: FC<{
  user: Person;
  size?: keyof typeof AVATAR_SIZES;
  className?: string;
}> = ({ user, size = 'sm', className }) => (
  <span
    aria-hidden="true"
    title={displayName(user)}
    style={{ backgroundColor: colorFor(user.id) }}
    className={cn(
      'inline-grid place-items-center shrink-0 rounded-full font-medium leading-none tracking-wide text-(--w-cream) ring-2 ring-(--w-page)',
      AVATAR_SIZES[size],
      className,
    )}
  >
    {initials(user)}
  </span>
);

/** A few people, overlapping */
export const Avatars: FC<{
  users: Array<Person>;
  size?: keyof typeof AVATAR_SIZES;
}> = ({ users, size = 'sm' }) => (
  <span className="flex -space-x-1.5">
    {users.map((user) => (
      <Avatar key={user.id} user={user} size={size} />
    ))}
  </span>
);

/**
 * Who a list's face shows: who it's for, not who made it. A list for a friend wears
 * theirs; one for someone who isn't on here, a face made from the name it's for; any
 * other list, its owners'.
 */
export const listFaces = (list: {
  kind: string;
  forName: string;
  forUser: Person | null;
  admins: Array<Person>;
}): Array<Person> => {
  if (list.kind === 'us') return listOwners(list);
  if (list.kind !== 'someone') return list.admins;
  if (list.forUser) return [list.forUser];
  return [namedPerson(list.forName.trim() || '?')];
};

/** Someone who isn't on here, as a person made from their name */
const namedPerson = (name: string): Person => ({
  id: `for:${name.toLowerCase()}`,
  username: name,
  fullName: name,
});

/**
 * Whose list it is: its admins, and on a list for "us", the other half named but not on
 * here too
 */
export const listOwners = (list: {
  kind: string;
  forName: string;
  forUser: Person | null;
  admins: Array<Person>;
}): Array<Person> =>
  list.kind === 'us' && !list.forUser && list.forName.trim()
    ? [...list.admins, namedPerson(list.forName.trim())]
    : list.admins;

/**
 * A list's face: its owner, or two of its owners stacked corner to corner when it
 * has more, set far enough apart that both sets of initials show. Either way it
 * takes the same room, so the rows' titles line up.
 */
export const ListFace: FC<{ users: Array<Person> }> = ({ users }) => (
  <span className="relative shrink-0 w-14 h-11">
    {users.length === 1 && <Avatar user={users[0]} size="lg" />}
    {users.length > 1 && (
      <>
        <Avatar user={users[0]} size="md" className="absolute top-0 left-0" />
        <Avatar
          user={users[1]}
          size="md"
          className="absolute right-0 bottom-0"
        />
      </>
    )}
  </span>
);

// ---- the top bar ----

/** Where a page's own buttons sit in the top bar, across from the logo */
export const HEADER_ACTIONS = 'wish-header-actions';

/** A page's buttons, put up in the top bar while it's showing */
export const HeaderActions: FC<{ children: ReactNode }> = ({ children }) => {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById(HEADER_ACTIONS)), []);
  return slot ? createPortal(children, slot) : null;
};

/** Where a page hangs something under the top bar, stuck there with it */
export const HEADER_BELOW = 'wish-header-below';

/** Something stuck under the top bar while the page is showing */
export const UnderHeader: FC<{ children: ReactNode }> = ({ children }) => {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById(HEADER_BELOW)), []);
  return slot ? createPortal(children, slot) : null;
};

// ---- bits of page ----

/** One turn of the loading flower, in ms */
const SPIN_MS = 1600;

/**
 * The one loader: the flower, alone in the middle of the screen over the whole page,
 * until everything the page needs is in. It's set on the clock, so when one hands off to
 * another (signing in, then a page's data) the flower keeps turning instead of jumping.
 */
export const Loading: FC = () => {
  const [delay] = useState(() => -(performance.now() % SPIN_MS));
  return createPortal(
    <div
      role="status"
      aria-label="loading"
      className="wish-theme fixed inset-0 z-50 grid place-items-center bg-(--w-page)"
    >
      <img
        src={MARK}
        alt=""
        className="size-10 animate-spin"
        style={{
          animationDuration: `${SPIN_MS}ms`,
          animationDelay: `${delay}ms`,
        }}
      />
    </div>,
    document.body,
  );
};

export const Message: FC<{ children: ReactNode; error?: boolean }> = ({
  children,
  error,
}) =>
  error ? (
    <p className="flex items-center gap-2 text-[#a3402c]" role="alert">
      <FontAwesomeIcon icon={faTriangleExclamation} />
      {children}
    </p>
  ) : (
    <p className="leading-relaxed text-(--w-soft)">{children}</p>
  );

/** The small italic line over a heading, or between parts of a list */
export const Kicker: FC<{ children: ReactNode; className?: string }> = ({
  children,
  className,
}) => (
  <p className={cn('text-sm italic text-(--w-soft)', className)}>{children}</p>
);

/** A section's name, with an optional count and something on the right */
export const SectionHead: FC<{
  children: ReactNode;
  count?: number;
}> = ({ children, count }) => (
  // The count runs on after the words, so a long name that wraps keeps it beside its
  // last word, not stranded at the far edge
  <h2 className="text-2xl leading-tight text-balance">
    {children}
    {count !== undefined && (
      <span className="inline-block ml-2.5 px-2.5 py-0.5 rounded-full bg-(--w-chip) text-sm leading-normal align-[0.2em] text-(--w-soft)">
        {count}
      </span>
    )}
  </h2>
);

// ---- pressables ----

const BUTTON_VARIANTS = {
  /** The one thing to do: an ink pill */
  primary:
    'bg-(--w-ink) text-(--w-cream) hover:bg-[#463d36] disabled:bg-(--w-chip) disabled:text-(--w-soft)',
  /** Something else you can do: a soft pill on the card color */
  soft: 'bg-(--w-card) text-(--w-ink) hover:bg-(--w-banner) disabled:text-(--w-soft)',
  /** Adding something: a dashed outline */
  dashed:
    'bg-transparent text-(--w-soft) border-[1.5px] border-dashed border-(--w-line) hover:text-(--w-ink) hover:border-(--w-soft)',
} as const;

const BUTTON_SIZES = {
  sm: 'px-4 py-2 text-[0.95rem]',
  md: 'px-6 py-3 text-lg',
} as const;

export const Button: FC<
  ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: keyof typeof BUTTON_VARIANTS;
    size?: keyof typeof BUTTON_SIZES;
    icon?: IconDefinition;
    busy?: boolean;
    ref?: Ref<HTMLButtonElement>;
  }
> = ({
  variant = 'primary',
  size = 'md',
  icon,
  busy,
  className,
  children,
  type = 'button',
  ...props
}) => (
  <button
    type={type}
    {...props}
    className={cn(
      'wish-press inline-flex items-center justify-center gap-2 rounded-full leading-none cursor-pointer disabled:cursor-default',
      BUTTON_VARIANTS[variant],
      BUTTON_SIZES[size],
      className,
    )}
  >
    {/* Busy, its icon turns into a spinner, softly */}
    {busy ? (
      <span key="busy" className="wish-swap inline-flex">
        <FontAwesomeIcon icon={faSpinner} spin className="text-[0.85em]" />
      </span>
    ) : (
      icon && (
        <span key={icon.iconName} className="wish-swap inline-flex">
          <FontAwesomeIcon icon={icon} className="text-[0.85em]" />
        </span>
      )
    )}
    {children}
  </button>
);

/** A small round pressable, for an icon on its own */
export const IconButton: FC<{
  icon: IconDefinition;
  label: string;
  onClick: () => void;
  active?: boolean;
  className?: string;
}> = ({ icon, label, onClick, active, className }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    aria-pressed={active}
    onClick={onClick}
    className={cn(
      'wish-press grid place-items-center shrink-0 size-9 rounded-full cursor-pointer text-sm',
      active
        ? 'bg-(--w-ink) text-(--w-cream)'
        : 'bg-(--w-card) text-(--w-ink) hover:bg-(--w-banner)',
      className,
    )}
  >
    <FontAwesomeIcon key={icon.iconName} icon={icon} className="wish-swap" />
  </button>
);

/** A pill you tap on or off: occasions, friends, choices that fit on a line */
export const Chip: FC<
  ButtonHTMLAttributes<HTMLButtonElement> & {
    on: boolean;
    icon?: IconDefinition;
    dashed?: boolean;
  }
> = ({ on, icon, dashed, className, children, ...props }) => (
  <button
    type="button"
    {...props}
    className={cn(
      'wish-press flex items-center gap-2 px-3.5 py-2 rounded-full leading-none cursor-pointer',
      on
        ? 'bg-(--w-ink) text-(--w-cream)'
        : dashed
          ? 'border-[1.5px] border-dashed border-(--w-line) text-(--w-ink) hover:bg-(--w-card)'
          : 'bg-(--w-card) text-(--w-ink) hover:bg-(--w-banner)',
      className,
    )}
  >
    {icon && <FontAwesomeIcon icon={icon} className="text-xs" />}
    {children}
  </button>
);

/**
 * One answer to a question, as a soft card you tap: the picked one turns ink. Each is a
 * radio (or, with multi, a checkbox) for screen readers.
 */
export const ChoiceCard: FC<{
  icon: IconDefinition;
  /** An answer about people wears their faces instead of its icon */
  faces?: Array<Person>;
  title: ReactNode;
  description?: ReactNode;
  selected: boolean;
  onSelect: () => void;
  /** A little tag beside the title, like "suggested" */
  tag?: string;
  multi?: boolean;
}> = ({ icon, faces, title, description, selected, onSelect, tag, multi }) => (
  <button
    type="button"
    role={multi ? 'checkbox' : 'radio'}
    aria-checked={selected}
    onClick={onSelect}
    className={cn(
      'wish-press [--press:0.985] flex items-start gap-3.5 w-full p-4 text-left rounded-3xl cursor-pointer',
      selected
        ? 'bg-(--w-ink) text-(--w-cream)'
        : 'bg-(--w-card) text-(--w-ink) hover:bg-(--w-banner)',
    )}
  >
    {faces && faces.length > 0 ? (
      <ListFace users={faces} />
    ) : (
      <span
        className={cn(
          'grid place-items-center shrink-0 size-10 rounded-full text-sm',
          selected
            ? 'bg-(--w-cream)/15 text-(--w-cream)'
            : 'bg-(--w-plate) text-(--w-deep)',
        )}
      >
        <FontAwesomeIcon icon={icon} />
      </span>
    )}
    <span className="flex flex-col gap-1 flex-1 min-w-0 pt-0.5">
      <span className="flex items-center gap-2 text-xl leading-tight">
        {title}
        {tag && (
          <span
            className={cn(
              'px-2 py-0.5 rounded-full text-xs italic',
              selected
                ? 'bg-(--w-gold) text-(--w-ink)'
                : 'bg-(--w-chip) text-(--w-soft)',
            )}
          >
            {tag}
          </span>
        )}
      </span>
      {description && (
        <span
          className={cn(
            'leading-snug text-[0.95rem]',
            selected ? 'text-(--w-cream)/80' : 'text-(--w-soft)',
          )}
        >
          {description}
        </span>
      )}
    </span>
    <span
      aria-hidden="true"
      className={cn(
        'grid place-items-center shrink-0 size-6 mt-2 text-[0.65rem]',
        multi ? 'rounded-lg' : 'rounded-full',
        selected
          ? 'bg-(--w-cream) text-(--w-ink)'
          : 'border-[1.5px] border-(--w-line)',
      )}
    >
      {selected && <FontAwesomeIcon icon={faCheck} className="wish-tick" />}
    </span>
  </button>
);

/**
 * One setting on a made list, as a card: what it is, what it's set to now. Tap it to
 * change it in a drawer.
 */
export const SettingCard: FC<{
  icon: IconDefinition;
  /** A setting about people wears their faces instead of its icon */
  faces?: Array<Person>;
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  onOpen: () => void;
}> = ({ icon, faces, label, value, detail, onOpen }) => (
  <button
    type="button"
    onClick={onOpen}
    className="wish-press [--press:0.985] flex items-center gap-3.5 w-full p-4 text-left rounded-3xl bg-(--w-card) cursor-pointer hover:bg-(--w-banner)"
  >
    {faces && faces.length > 0 ? (
      <ListFace users={faces} />
    ) : (
      <span className="grid place-items-center shrink-0 size-10 rounded-full bg-(--w-plate) text-sm text-(--w-deep)">
        <FontAwesomeIcon icon={icon} />
      </span>
    )}
    <span className="flex flex-col gap-0.5 flex-1 min-w-0">
      <span className="text-sm text-(--w-soft)">{label}</span>
      <span className="text-xl leading-tight text-(--w-deep) line-clamp-2 break-words">
        {value}
      </span>
      {detail && (
        <span className="text-sm leading-snug text-(--w-soft) line-clamp-2">
          {detail}
        </span>
      )}
    </span>
    <FontAwesomeIcon
      icon={faChevronRight}
      className="shrink-0 text-sm text-(--w-soft)"
    />
  </button>
);

/**
 * Where a layer over the page should sit so an on-screen keyboard doesn't cover it.
 * A phone's keyboard shrinks only the visible part of the page, not the fixed layers
 * on it, so a drawer pinned to the bottom ends up under the keys. This follows the
 * visible part instead; undefined when nothing's in the way (no keyboard, a desktop).
 */
export const useKeyboardSafeArea = (): CSSProperties | undefined => {
  const [area, setArea] = useState<{ top: number; height: number } | null>(
    null,
  );
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () =>
      setArea(
        // A keyboard takes a good chunk of the screen; smaller changes are just the
        // browser's toolbars
        viewport.height < window.innerHeight * 0.85
          ? { top: viewport.offsetTop, height: viewport.height }
          : null,
      );
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, []);
  return area
    ? { top: area.top, height: area.height, bottom: 'auto' }
    : undefined;
};

/**
 * A drawer over the page for changing one thing: up from the bottom on a phone, in from
 * the right on a wide screen. Its buttons stay put at the bottom while the middle scrolls.
 */
export const Drawer: FC<{
  title: ReactNode;
  sub?: ReactNode;
  onClose: () => void;
  /** It's done its job (saved, say): it slides away, then closes */
  done?: boolean;
  children: ReactNode;
  footer: ReactNode;
}> = ({ title, sub, onClose, done, children, footer }) => {
  // Closing slides it back out the way it came before it goes
  const [leaving, setLeaving] = useState(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const leave = useCallback(() => setLeaving(true), []);
  // A breath of air as it comes up, and as it goes
  useEffect(() => sound.open(), []);
  useEffect(() => {
    if (!leaving) return;
    sound.close();
    const t = window.setTimeout(() => closeRef.current(), calm() ? 0 : 220);
    return () => window.clearTimeout(t);
  }, [leaving]);
  useEffect(() => {
    if (done) leave();
  }, [done, leave]);
  const keyboardSafe = useKeyboardSafeArea();

  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) =>
      e.key === 'Escape' &&
      !document.querySelector('[role=alertdialog]') &&
      leave();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [leave]);

  return createPortal(
    // wish-theme paints the page color; here the page should show through the backdrop
    <div
      className="wish-theme fixed inset-0 z-40 flex items-end sm:items-stretch sm:justify-end"
      style={{ backgroundColor: 'transparent', ...keyboardSafe }}
    >
      <div
        className={cn(
          'wish-backdrop absolute inset-0',
          leaving && 'is-leaving',
        )}
        style={{ backgroundColor: 'rgb(43 37 32 / 0.4)' }}
        onClick={leave}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="wish-drawer-title"
        className={cn(
          'wish-drawer relative flex flex-col w-full sm:max-w-md max-h-[92%] sm:max-h-none rounded-t-3xl sm:rounded-none sm:rounded-l-3xl bg-(--w-page) text-(--w-ink) shadow-2xl',
          leaving && 'is-leaving',
        )}
      >
        <div className="flex items-start gap-2 pl-5 pr-3 pt-5 sm:pt-[max(1.25rem,env(safe-area-inset-top))]">
          <div className="flex flex-col gap-1 flex-1 pt-1">
            <h2
              id="wish-drawer-title"
              className="text-[1.7rem] leading-[1.1] text-(--w-deep)"
            >
              {title}
            </h2>
            {sub && <p className="leading-snug text-(--w-soft)">{sub}</p>}
          </div>
          <IconButton icon={faXmark} label="close" onClick={leave} />
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-5 pt-4 pb-4">
          {children}
        </div>
        <div className="flex gap-2 px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {footer}
        </div>
      </div>
    </div>,
    document.body,
  );
};

/** A field's label: what to type, and maybe a quiet hint */
export const FieldLabel: FC<{ children: ReactNode; hint?: string }> = ({
  children,
  hint,
}) => (
  <span className="text-lg leading-tight">
    {children}
    {hint && (
      <span className="ml-2 text-sm italic text-(--w-soft)">{hint}</span>
    )}
  </span>
);

export const TextField: FC<
  InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; hint?: string }
> = ({ label, hint, className, id, ...props }) => (
  <label htmlFor={id} className="flex flex-col gap-2">
    <FieldLabel hint={hint}>{label}</FieldLabel>
    <input id={id} {...props} className={cn('wish-field', className)} />
  </label>
);

/**
 * A thing's picture, just as the shop sends it: its own shape and its own background,
 * rounded to the card. White under it only so a see-through PNG doesn't take the card's
 * color. A picture that won't load (the shop moved it, or won't share it) just isn't there.
 */
export const ItemImage: FC<{
  src: string;
  className?: string;
  onMissing?: () => void;
}> = ({ src, className, onMissing }) => {
  const [broken, setBroken] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  if (broken === src) return null;
  return (
    // Until it's in, the plate holds its place, breathing softly; then it fades up
    <div
      className={cn(
        'rounded-2xl',
        loaded !== src && 'aspect-[4/3] bg-(--w-plate) wish-waiting',
      )}
    >
      <FadeImg
        key={src}
        src={src}
        alt=""
        loading="lazy"
        // Some shops refuse pictures shown on other sites when they can tell
        referrerPolicy="no-referrer"
        onShown={() => setLoaded(src)}
        onError={() => {
          setBroken(src);
          onMissing?.();
        }}
        className={cn('block w-full h-auto bg-white rounded-2xl', className)}
      />
    </div>
  );
};

/**
 * A picture that fades up as it arrives instead of popping in; one already in the
 * browser's cache shows straight away. Key it by its src to fade each new one.
 */
export const FadeImg: FC<
  ImgHTMLAttributes<HTMLImageElement> & {
    /** It's in: loaded now, or already there from the cache */
    onShown?: (img: HTMLImageElement) => void;
  }
> = ({ className, onLoad, onShown, ...props }) => {
  const [loaded, setLoaded] = useState(false);
  const shownRef = useRef(onShown);
  shownRef.current = onShown;
  const seen = useCallback((el: HTMLImageElement | null) => {
    if (el?.complete && el.naturalWidth > 0) {
      setLoaded(true);
      shownRef.current?.(el);
    }
  }, []);
  return (
    <img
      ref={seen}
      {...props}
      onLoad={(e) => {
        setLoaded(true);
        onShown?.(e.currentTarget);
        onLoad?.(e);
      }}
      className={cn('wish-img', loaded && 'is-loaded', className)}
    />
  );
};

/** A shop's own icon in a small round plate; its first letter when it has none */
export const StoreLogo: FC<{ store: Store; size?: 'sm' | 'md' }> = ({
  store,
  size = 'sm',
}) => {
  const [missing, setMissing] = useState(false);
  const icon = storeIcon(store);
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid place-items-center shrink-0 overflow-hidden rounded-full bg-(--w-cream) text-(--w-soft) not-italic leading-none',
        size === 'sm' ? 'size-4 text-[0.55rem]' : 'size-6 text-xs',
      )}
    >
      {icon && !missing ? (
        <FadeImg
          src={icon}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setMissing(true)}
          className={size === 'sm' ? 'size-3' : 'size-4'}
        />
      ) : store.key ? (
        store.name[0].toUpperCase()
      ) : (
        <FontAwesomeIcon icon={faLinkSlash} />
      )}
    </span>
  );
};

// ---- are you sure? ----

type ConfirmOptions = {
  title: ReactNode;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
};
type Ask = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<Ask | null>(null);

/** Asks "are you sure?" in Wishlist's own dialog */
export const useConfirm = () => {
  const ask = useContext(ConfirmContext);
  if (!ask) throw new Error('useConfirm must be inside ConfirmProvider');
  return ask;
};

export const ConfirmProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const [asking, setAsking] = useState<
    (ConfirmOptions & { answer: (ok: boolean) => void }) | null
  >(null);
  const confirmButton = useRef<HTMLButtonElement>(null);

  const ask = useCallback<Ask>(
    (options) =>
      new Promise((resolve) =>
        setAsking({
          ...options,
          answer: (ok) => {
            setAsking(null);
            resolve(ok);
          },
        }),
      ),
    [],
  );

  useEffect(() => {
    if (!asking) return;
    confirmButton.current?.focus();
    const onKey = (e: KeyboardEvent) =>
      e.key === 'Escape' && asking.answer(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [asking]);

  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      {asking &&
        createPortal(
          <div
            className="wish-theme wish-backdrop fixed inset-0 z-50 grid place-items-center p-4"
            style={{ backgroundColor: 'rgb(43 37 32 / 0.4)' }}
            onClick={() => asking.answer(false)}
          >
            <div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="wish-confirm-title"
              onClick={(e) => e.stopPropagation()}
              className="wish-pop-in flex flex-col gap-3 w-full max-w-sm p-6 rounded-3xl bg-(--w-card)"
            >
              <p id="wish-confirm-title" className="text-2xl leading-tight">
                {asking.title}
              </p>
              {asking.message && <Message>{asking.message}</Message>}
              <div className="flex gap-2 pt-2">
                <Button
                  variant="soft"
                  className="flex-1 bg-(--w-banner)"
                  onClick={() => asking.answer(false)}
                >
                  {asking.cancelLabel ?? 'cancel'}
                </Button>
                <Button
                  ref={confirmButton}
                  className="flex-1"
                  onClick={() => asking.answer(true)}
                >
                  {asking.confirmLabel ?? 'yes'}
                </Button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </ConfirmContext.Provider>
  );
};
