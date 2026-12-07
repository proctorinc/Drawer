// Wishlist's small parts, in its own soft boutique style: Fraunces in its soft cut,
// rounded cards in the occasion's colors (the --w-* variables in styles.css), ink pills
// for what you press. Nothing here is the Daily Doodle's.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faCheck,
  faChevronRight,
  faLinkSlash,
  faPlus,
  faSpinner,
  faTriangleExclamation,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { MARK, PETAL } from './brand';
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
  PointerEvent as ReactPointerEvent,
  Ref,
} from 'react';
import type { User } from '@/api/Api';
import useAuth from '@/auth/hooks/useAuth';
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
export const names = (
  users: Array<Pick<User, 'username' | 'fullName'>>,
  /** What joins the last two: "&", or "and" in a sentence ("by jenny and jon") */
  and = '&',
) => {
  const list = users.map(firstName);
  if (list.length <= 1) return list.join('');
  return `${list.slice(0, -1).join(', ')} ${and} ${list[list.length - 1]}`;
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

/** "Pa's", "James'", or '' for no one */
const possessive = (name: string) =>
  !name ? '' : name.endsWith('s') ? `${name}'` : `${name}'s`;

/**
 * The title for a list left untitled, as its maker sees it while making it: "My
 * wishlist", "Pa's wishlist". Nobody's name is kept in a title; it's made from who
 * the list is for as they are now.
 */
export const defaultTitle = (kind: string, forName: string) =>
  kind === 'me'
    ? 'My wishlist'
    : kind === 'us'
      ? 'Our wishlist'
      : `${possessive(forName.trim()) || 'Their'} wishlist`;

/**
 * A list's title as you see it. One left untitled is named for whose it is, from
 * everyone's names as they are now: "My wishlist" to its maker, "Pa's wishlist" to
 * everyone else (server/internal/apps/wishlist/lists.go titleOf).
 */
export const listTitle = (
  list: {
    title: string;
    kind: string;
    forName: string;
    forUser: Person | null;
    admins: Array<Person>;
  },
  myId: string | undefined,
) => {
  if (list.title.trim()) return list.title;
  const runs = list.admins.some((a) => a.id === myId);
  if (list.kind === 'someone' || runs)
    return defaultTitle(list.kind, list.forName);
  return `${possessive(names(listOwners(list))) || 'Their'} wishlist`;
};

/** listTitle, for you */
export const useListTitle = (list: Parameters<typeof listTitle>[0]) =>
  listTitle(list, useAuth().user?.id);

/** A list's title as you see it, as text */
export const ListTitle: FC<{ list: Parameters<typeof listTitle>[0] }> = ({
  list,
}) => <>{useListTitle(list)}</>;

/** Item.forWhom for the other half of a list for "us" who's named but isn't on here */
const FOR_NAMED = 'named';

/**
 * Who a list's things can each be for, as Item.forWhom and the person: the people a list
 * for "us" is for, when there's more than one. None on any other list.
 */
export const forWhoms = (list: {
  kind: string;
  forName: string;
  forUser: Person | null;
  admins: Array<Person>;
}): Array<{ key: string; person: Person }> => {
  if (list.kind !== 'us') return [];
  const people = listOwners(list).map((person) => ({
    key: list.admins.some((a) => a.id === person.id) ? person.id : FOR_NAMED,
    person,
  }));
  return people.length > 1 ? people : [];
};

/** Who a thing on the list is for, or null for no one in particular */
export const forWhomOf = (
  list: Parameters<typeof forWhoms>[0],
  item: { forWhom: string },
): Person | null =>
  forWhoms(list).find((w) => w.key === item.forWhom)?.person ?? null;

/**
 * A list's face: its owner, or two of its owners stacked corner to corner when it
 * has more, set far enough apart that both sets of initials show. Either way it
 * takes the same room, so the rows' titles line up.
 */
export const ListFace: FC<{ users: Array<Person> }> = ({ users }) => (
  <span className="relative shrink-0 flex items-center justify-center w-14 h-11">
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

/** How many loaders are showing right now; the one overlay stays while any are */
let loaders = 0;
let overlay: HTMLDivElement | null = null;
let revealing: Array<Animation> = [];
let leaveTimer: ReturnType<typeof setTimeout> | undefined;

/** The one overlay: a flower turning in the middle of the page, a petal disc under it */
const showOverlay = () => {
  clearTimeout(leaveTimer);
  // Caught mid-reveal: back to loading
  revealing.forEach((a) => a.cancel());
  revealing = [];
  if (overlay) return;
  overlay = document.createElement('div');
  overlay.setAttribute('role', 'status');
  overlay.setAttribute('aria-label', 'loading');
  overlay.className =
    'wish-theme fixed inset-0 z-50 grid place-items-center overflow-hidden bg-(--w-page)';
  const disc = document.createElement('div');
  disc.className = 'wish-loader-disc absolute size-20 rounded-full';
  disc.style.background = PETAL;
  disc.style.transform = 'scale(0)';
  const img = document.createElement('img');
  img.src = MARK;
  img.alt = '';
  img.className = 'wish-loader-mark relative size-20 animate-spin';
  img.style.animationDuration = `${SPIN_MS}ms`;
  overlay.append(disc, img);
  document.body.append(overlay);
};

/**
 * The last loader's gone: the petal color blooms out from the flower to fill the page,
 * then fades quickly to show the app.
 */
const revealApp = () => {
  const el = overlay;
  if (!el) return;
  const done = () => {
    el.remove();
    if (overlay === el) overlay = null;
    revealing = [];
  };
  el.setAttribute('aria-hidden', 'true');
  el.removeAttribute('role');
  if (calm()) {
    const fade = el.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 150,
      fill: 'forwards',
    });
    revealing = [fade];
    fade.onfinish = done;
    return;
  }
  const disc = el.querySelector<HTMLElement>('.wish-loader-disc')!;
  const mark = el.querySelector<HTMLElement>('.wish-loader-mark')!;
  // Far enough to cover the farthest corner from the middle
  const scale =
    (2 * Math.hypot(window.innerWidth, window.innerHeight)) /
    2 /
    disc.offsetWidth;
  const bloom = disc.animate(
    [{ transform: 'scale(0)' }, { transform: `scale(${scale * 1.05})` }],
    {
      duration: 520,
      easing: 'cubic-bezier(0.55, 0, 0.35, 1)',
      fill: 'forwards',
    },
  );
  // Added onto its spin, so it keeps turning as it grows away
  const grow = mark.animate(
    [{ transform: 'scale(1)' }, { transform: 'scale(1.6)' }],
    { duration: 320, easing: 'ease-in', fill: 'forwards', composite: 'add' },
  );
  const vanish = mark.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: 260,
    easing: 'ease-in',
    fill: 'forwards',
  });
  const fade = el.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: 220,
    delay: 500,
    easing: 'ease-out',
    fill: 'forwards',
  });
  revealing = [bloom, grow, vanish, fade];
  fade.onfinish = done;
};

/**
 * The one loader: the flower, alone in the middle of the screen over the whole page,
 * until everything the page needs is in. Every loader shares one overlay, so when one
 * hands off to another (signing in, then a page's data) the flower keeps turning; only
 * when the last one goes does the petal color bloom out and fade to show the app.
 */
export const Loading: FC = () => {
  useLayoutEffect(() => {
    loaders++;
    showOverlay();
    return () => {
      loaders--;
      // Wait a beat, so a loader handing off to the next doesn't reveal in between
      clearTimeout(leaveTimer);
      leaveTimer = setTimeout(() => {
        if (loaders === 0) revealApp();
      }, 80);
    };
  }, []);
  return null;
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

/** "Add one of these": a small plus leading the thing's own icon (+ list, + present) */
export const PlusIcon: FC<{ icon: IconDefinition; className?: string }> = ({
  icon,
  className,
}) => (
  <span className={cn('inline-flex items-center gap-[0.4em]', className)}>
    <FontAwesomeIcon icon={faPlus} className="text-[0.7em]" />
    <FontAwesomeIcon icon={icon} />
  </span>
);

export const Button: FC<
  ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: keyof typeof BUTTON_VARIANTS;
    size?: keyof typeof BUTTON_SIZES;
    icon?: IconDefinition;
    /** A small plus before the icon: adding one of these */
    plus?: boolean;
    busy?: boolean;
    ref?: Ref<HTMLButtonElement>;
  }
> = ({
  variant = 'primary',
  size = 'md',
  icon,
  plus,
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
          {plus ? (
            <PlusIcon icon={icon} className="text-[0.85em]" />
          ) : (
            <FontAwesomeIcon icon={icon} className="text-[0.85em]" />
          )}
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
                ? 'bg-(--w-rose) text-(--w-cream)'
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
 * A setting that's on or off, as a card like a ChoiceCard's, with a switch at its end.
 * It stays the card's color either way: the switch says whether it's on.
 */
export const SwitchCard: FC<{
  icon: IconDefinition;
  title: ReactNode;
  description?: ReactNode;
  on: boolean;
  onChange: (on: boolean) => void;
}> = ({ icon, title, description, on, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    onClick={() => onChange(!on)}
    className="wish-press [--press:0.985] flex items-start gap-3.5 w-full p-4 text-left rounded-3xl cursor-pointer bg-(--w-card) text-(--w-ink) hover:bg-(--w-banner)"
  >
    <span className="grid place-items-center shrink-0 size-10 rounded-full text-sm bg-(--w-plate) text-(--w-deep)">
      <FontAwesomeIcon icon={icon} />
    </span>
    <span className="flex flex-col gap-1 flex-1 min-w-0 pt-0.5">
      <span className="text-xl leading-tight">{title}</span>
      {description && (
        <span className="leading-snug text-[0.95rem] text-(--w-soft)">
          {description}
        </span>
      )}
    </span>
    <span
      aria-hidden="true"
      className={cn(
        'relative shrink-0 w-11 h-6 mt-2 rounded-full transition-colors duration-200',
        on ? 'bg-(--w-ink)' : 'bg-(--w-plate) border-[1.5px] border-(--w-line)',
      )}
    >
      <span
        className={cn(
          'absolute top-1/2 -translate-y-1/2 size-4.5 rounded-full transition-[left,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
          on
            ? 'left-[calc(100%-1.375rem)] bg-(--w-cream)'
            : 'left-0.5 bg-(--w-line)',
        )}
      />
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
  /** A setting about a picture shows it, small, instead of its icon */
  thumb?: string | null;
  onOpen: () => void;
}> = ({ icon, faces, label, value, detail, thumb, onOpen }) => (
  <button
    type="button"
    onClick={onOpen}
    className="wish-press [--press:0.985] flex items-center gap-3.5 w-full p-4 text-left rounded-3xl bg-(--w-card) cursor-pointer hover:bg-(--w-banner)"
  >
    {thumb ? (
      <img
        src={thumb}
        alt=""
        className="shrink-0 size-10 rounded-xl object-cover object-[50%_30%]"
      />
    ) : faces && faces.length > 0 ? (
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

/** How a sheet goes: `then` is handed to its onClose; quiet skips the breath of air */
export type SheetLeave<T> = { then?: T; quiet?: boolean };

/**
 * What every sheet over the page does, whatever's in it: a breath of air as it comes up
 * and as it goes, sliding back out before it's gone, Escape and the backdrop and the X
 * asking to close (`canLeave` gets a say first: changes not saved yet), the page behind
 * held still, and on a phone a handle to pull it down by. `done` sends it away without
 * asking: it's done its job, or the browser's back button already took it.
 */
export const useSheet = <T = never,>({
  onClose,
  canLeave,
  done,
}: {
  onClose: (then?: T) => void;
  canLeave?: () => boolean | Promise<boolean>;
  done?: boolean;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [leaving, setLeaving] = useState<SheetLeave<T> | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const canLeaveRef = useRef(canLeave);
  canLeaveRef.current = canLeave;
  const leave = useCallback(
    (how: SheetLeave<T> = {}) => setLeaving((l) => l ?? how),
    [],
  );
  const requestClose = useCallback(async () => {
    const ask = canLeaveRef.current;
    if (ask && !(await ask())) return false;
    leave();
    return true;
  }, [leave]);

  useEffect(() => sound.open(), []);
  useEffect(() => {
    if (!leaving) return;
    if (!leaving.quiet) sound.close();
    const t = window.setTimeout(
      () => closeRef.current(leaving.then),
      calm() ? 0 : 220,
    );
    return () => window.clearTimeout(t);
  }, [leaving]);
  useEffect(() => {
    if (done) leave();
  }, [done, leave]);

  // The page behind stays put; Escape closes (unless an "are you sure?" is up)
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) =>
      e.key === 'Escape' &&
      !document.querySelector('[role=alertdialog]') &&
      void requestClose();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [requestClose]);

  // On a phone it's a drawer: pulled down by its handle far enough, it goes
  const dragFrom = useRef<number | null>(null);
  const dragTo = (dy: number, settle?: boolean) => {
    const el = ref.current;
    if (!el) return;
    el.style.transition = settle
      ? 'translate 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)'
      : 'none';
    el.style.translate = `0 ${dy}px`;
  };
  const handle = {
    onPointerDown: (e: ReactPointerEvent) => {
      if (!window.matchMedia('(width < 40rem)').matches) return;
      dragFrom.current = e.clientY;
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: ReactPointerEvent) => {
      if (dragFrom.current === null) return;
      dragTo(Math.max(0, e.clientY - dragFrom.current));
    },
    onPointerUp: (e: ReactPointerEvent) => {
      if (dragFrom.current === null) return;
      const dy = e.clientY - dragFrom.current;
      dragFrom.current = null;
      // A tap on the handle puts it away too, like the backdrop does
      if (dy < 6) {
        dragTo(0);
        void requestClose();
        return;
      }
      if (dy < 90) return dragTo(0, true);
      void requestClose().then((closed) => !closed && dragTo(0, true));
    },
    onPointerCancel: () => {
      dragFrom.current = null;
      dragTo(0, true);
    },
  };

  return { ref, leaving: !!leaving, leave, requestClose, handle };
};

export type SheetControls = Pick<
  ReturnType<typeof useSheet>,
  'ref' | 'leaving' | 'requestClose' | 'handle'
>;

/**
 * A sheet over the page, every one of them dressed alike: a handle centered at the top
 * on a phone (where it's a drawer up from the bottom) and an X in the top right corner.
 * On a wide screen it rises in the middle, or with `side` comes in from the right.
 * What's inside leaves room for both: some air at the top, and its heading clear of the X.
 */
export const Sheet: FC<{
  sheet: SheetControls;
  side?: boolean;
  /** The id of its heading, or failing that, words for it */
  labelledBy?: string;
  label?: string;
  className?: string;
  children: ReactNode;
}> = ({ sheet, side, labelledBy, label, className, children }) => {
  const keyboardSafe = useKeyboardSafeArea();
  const close = () => void sheet.requestClose();
  return createPortal(
    // wish-theme paints the page color; here the page should show through the backdrop
    <div
      className={cn(
        'wish-theme fixed inset-0 z-40 flex items-end',
        side
          ? 'sm:items-stretch sm:justify-end'
          : 'sm:items-center justify-center sm:p-6',
      )}
      style={{ backgroundColor: 'transparent', ...keyboardSafe }}
    >
      <div
        className={cn(
          'wish-backdrop absolute inset-0',
          sheet.leaving && 'is-leaving',
        )}
        style={{ backgroundColor: 'rgb(43 37 32 / 0.4)' }}
        onClick={close}
      />
      <div
        ref={sheet.ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : label}
        className={cn(
          'relative flex flex-col w-full max-h-[92%] rounded-t-3xl bg-(--w-page) text-(--w-ink) shadow-2xl',
          side
            ? 'wish-drawer sm:max-w-md sm:max-h-none sm:rounded-none sm:rounded-l-3xl'
            : 'wish-item-sheet sm:max-w-xl sm:rounded-3xl',
          className,
          sheet.leaving && 'is-leaving',
        )}
      >
        {/* The drawer's handle, on a phone: pull it down (or tap it) to put it away */}
        <div
          {...sheet.handle}
          aria-hidden="true"
          className="sm:hidden absolute top-0 inset-x-0 z-[5] grid place-items-center h-9 touch-none cursor-grab"
        >
          <span className="w-10 h-1.5 rounded-full bg-(--w-line)" />
        </div>
        <div
          className={cn(
            'absolute top-3 right-3 z-10',
            side && 'sm:top-[max(1rem,env(safe-area-inset-top))]',
          )}
        >
          <IconButton icon={faXmark} label="close" onClick={close} />
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
};

/**
 * A drawer over the page for changing one thing: up from the bottom on a phone, in from
 * the right on a wide screen. Its buttons stay put at the bottom while the middle scrolls.
 */
export const Drawer: FC<{
  title: ReactNode;
  sub?: ReactNode;
  onClose: () => void;
  /** It's done its job (saved, say), or was taken away: it slides away, then closes */
  done?: boolean;
  children: ReactNode;
  /** Its buttons along the bottom; none, and what's in it runs to the bottom */
  footer?: ReactNode;
  /** Its own size, say a set height so it doesn't jump as what's in it changes */
  className?: string;
}> = ({ title, sub, onClose, done, children, footer, className }) => {
  const sheet = useSheet({ onClose, done });
  return (
    <Sheet
      sheet={sheet}
      side
      labelledBy="wish-drawer-title"
      className={className}
    >
      <div className="flex flex-col gap-1 pl-5 pr-14 pt-8 sm:pt-[max(1.5rem,calc(env(safe-area-inset-top)+0.25rem))]">
        <h2
          id="wish-drawer-title"
          className="text-[1.7rem] leading-[1.1] text-(--w-deep)"
        >
          {title}
        </h2>
        {sub && <p className="leading-snug text-(--w-soft)">{sub}</p>}
      </div>
      <div
        className={cn(
          'flex-1 min-h-0 overflow-y-auto px-5 pt-4',
          footer ? 'pb-4' : 'pb-[max(1.25rem,env(safe-area-inset-bottom))]',
        )}
      >
        {children}
      </div>
      {footer && (
        <div className="flex gap-2 px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {footer}
        </div>
      )}
    </Sheet>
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

/** Wide enough for settings' tabs and their setting side by side */
const WIDE = '(min-width: 768px)';
export const useWide = () => {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => {
    const query = window.matchMedia(WIDE);
    const update = () => setWide(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return wide;
};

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
