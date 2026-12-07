// Wishlist's motion: the few moments that fill the screen (buying something, things added,
// a list made), wordless, like a phone's tap-to-pay check; the quiet notes that say something took, and small marks that let a card know it was
// just added or just bought when it shows up again. Simple and settled, never a party:
// no confetti, nothing bouncing for long. All of it steps aside for reduced motion.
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
import { faCheck } from '@fortawesome/free-solid-svg-icons';
import { PETAL } from './brand';
import * as sound from './sound';
import type { FC, ReactNode } from 'react';
import { cn } from '@/utils';

/** Whoever asked their phone for less motion gets fades instead of movement */
export const calm = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- marks: "this just happened", for whatever renders it next ----

const marks = new Map<string, number>();

/**
 * Notes that something just happened to a thing ("added:12", "bought:12"), so its card can
 * show it when it mounts: cards move between columns, and remount, as the list re-sorts
 */
export const mark = (key: string) => void marks.set(key, Date.now());

/**
 * Whether a thing was marked in the last few seconds. Read as it renders: a card that
 * remounts in the meantime (re-sorted into another column) shows it again.
 */
export const isFresh = (key: string, ms = 5000) => {
  const at = marks.get(key);
  return at !== undefined && Date.now() - at < ms;
};

// ---- a moment: the petal color fills the screen, shows it took, and goes ----

/** What just happened, which picks its picture and its sound */
export type MomentKind = 'buy' | 'add' | 'made';

export type MomentSpec = {
  /** Where the color grows out of: the button pressed. The middle of the screen without one. */
  from?: Element | null;
  /** Where it shrinks back into once it's said its piece, if that's on screen; else it fades */
  into?: () => Element | null;
  /**
   * Bought (a gift box, its lid popping, a check stamped on), things added (rows sliding
   * onto a list card), or a list made (the flower turning into place). No words on any.
   */
  kind: MomentKind;
  /** Things added: more than one shows the count on the card's badge */
  count?: number;
  /** The picture waits on this; if it fails, the moment just leaves */
  until?: Promise<unknown>;
  /** As it starts to go, so what comes next can rise as it fades */
  then?: () => void;
};

type MomentApi = {
  play: (spec: MomentSpec) => void;
  /** A moment is up: what it's about shouldn't change underneath until it goes */
  busy: boolean;
};

const MomentContext = createContext<MomentApi>({
  play: () => {},
  busy: false,
});

export const useMoment = () => useContext(MomentContext).play;

/** Whether a moment is up over the page right now */
export const useMomentUp = () => useContext(MomentContext).busy;

/**
 * A number held still while a moment is up, so it moves as the moment hands back to the
 * page (the bought bar fills as the ink shrinks into it). Numbers and strings only.
 */
export const useSettled = <T extends number | string>(value: T) => {
  const { busy } = useContext(MomentContext);
  const [held, setHeld] = useState(value);
  useEffect(() => {
    if (!busy) setHeld(value);
  }, [busy, value]);
  return busy ? held : value;
};

const GROW_MS = 560;
const HOLD_MS = 1250;
const LEAVE_MS = 520;

const centerOf = (el: Element | null | undefined) => {
  const r = el?.getBoundingClientRect();
  if (!r || (r.width === 0 && r.height === 0))
    return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

const onScreen = (el: Element | null) => {
  const r = el?.getBoundingClientRect();
  return (
    !!r &&
    r.bottom > 0 &&
    r.top < window.innerHeight &&
    r.right > 0 &&
    r.left < window.innerWidth
  );
};

const CREAM = 'var(--w-cream)';
const DEEP = 'var(--w-deep)';
const GOLD = 'var(--w-gold)';

/** The badge's check, drawn once the badge lands */
const Tick: FC<{ cx: number; cy: number; at: number }> = ({ cx, cy, at }) => (
  <path
    className="wish-m-tick"
    style={{ animationDelay: `${at}s` }}
    d={`M${cx - 7.5} ${cy + 0.5}l5 5 10.5-11`}
    fill="none"
    stroke={CREAM}
    strokeWidth="3.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    pathLength={1}
  />
);

/** "I'll get it": rings ripple out, the gift's lid pops, a check is stamped on its corner */
const Got: FC = () => (
  <svg viewBox="0 0 160 160" className="wish-m size-44" aria-hidden="true">
    {[0, 1].map((i) => (
      <circle
        key={i}
        className="wish-m-ripple"
        style={{ animationDelay: `${0.18 + i * 0.22}s` }}
        cx="80"
        cy="80"
        r="52"
        fill="none"
        stroke={CREAM}
        strokeWidth="2"
      />
    ))}
    <g className="wish-m-pop">
      <circle cx="80" cy="80" r="52" fill={CREAM} />
      <rect x="56" y="82" width="48" height="32" rx="4" fill={PETAL} />
      <rect x="77" y="82" width="6" height="32" fill={GOLD} />
      <g className="wish-m-lid">
        <ellipse
          cx="72.5"
          cy="61"
          rx="8"
          ry="4.6"
          transform="rotate(-28 72.5 61)"
          fill={GOLD}
        />
        <ellipse
          cx="87.5"
          cy="61"
          rx="8"
          ry="4.6"
          transform="rotate(28 87.5 61)"
          fill={GOLD}
        />
        <rect x="51" y="66" width="58" height="15" rx="4" fill={PETAL} />
        <rect x="77" y="66" width="6" height="15" fill={GOLD} />
        <circle cx="80" cy="65" r="3.6" fill={GOLD} />
      </g>
    </g>
    <g className="wish-m-badge">
      <circle
        cx="117"
        cy="47"
        r="17"
        fill={DEEP}
        stroke={PETAL}
        strokeWidth="3"
      />
      <Tick cx={117} cy={47} at={0.72} />
    </g>
  </svg>
);

/** Things added: a list card drops in, new rows slide onto it, a badge counts them */
const Added: FC<{ count: number }> = ({ count }) => {
  const rows = Math.min(Math.max(count, 1), 3);
  const badgeAt = 0.3 + rows * 0.13;
  return (
    <svg viewBox="0 0 160 160" className="wish-m size-44" aria-hidden="true">
      <g className="wish-m-drop">
        <rect x="40" y="26" width="80" height="108" rx="12" fill={CREAM} />
        <g stroke={PETAL} strokeWidth="5" strokeLinecap="round" opacity="0.35">
          <line x1="56" y1="48" x2="104" y2="48" />
          <line x1="56" y1="62" x2="92" y2="62" />
        </g>
        {Array.from({ length: rows }, (_, i) => (
          <g
            key={i}
            className="wish-m-row"
            style={{ animationDelay: `${0.28 + i * 0.13}s` }}
          >
            <circle cx="58" cy={80 + i * 15} r="4" fill={GOLD} />
            <line
              x1="68"
              y1={80 + i * 15}
              x2={i % 2 ? 94 : 104}
              y2={80 + i * 15}
              stroke={PETAL}
              strokeWidth="5"
              strokeLinecap="round"
            />
          </g>
        ))}
      </g>
      <g className="wish-m-badge" style={{ animationDelay: `${badgeAt}s` }}>
        <circle
          cx="118"
          cy="32"
          r="18"
          fill={DEEP}
          stroke={PETAL}
          strokeWidth="3"
        />
        {count > 1 ? (
          <text
            x="118"
            y="32"
            dy="0.36em"
            textAnchor="middle"
            fill={CREAM}
            fontSize={count > 9 ? 15 : 19}
            fontWeight="600"
          >
            {count}
          </text>
        ) : (
          <Tick cx={118} cy={32} at={badgeAt + 0.25} />
        )}
      </g>
    </svg>
  );
};

/** A list made: the flower, in cream, turns into place as a ring blooms out behind it */
const Made: FC = () => (
  <svg viewBox="0 0 160 160" className="wish-m size-44" aria-hidden="true">
    <circle
      className="wish-m-ripple"
      cx="80"
      cy="80"
      r="44"
      fill="none"
      stroke={CREAM}
      strokeWidth="2"
    />
    <g className="wish-m-flower">
      {[0, 72, 144, 216, 288].map((a) => (
        <ellipse
          key={a}
          cx="80"
          cy="47"
          rx="17.5"
          ry="25"
          transform={`rotate(${a} 80 80)`}
          fill={CREAM}
        />
      ))}
      <circle cx="80" cy="80" r="13" fill={GOLD} />
      <circle cx="80" cy="80" r="8" fill={DEEP} />
    </g>
  </svg>
);

const LABELS: Record<MomentKind, (n: number) => string> = {
  buy: () => 'got it',
  add: (n) => (n > 1 ? `added ${n}` : 'added'),
  made: () => 'list made',
};

const Moment: FC<{
  spec: MomentSpec;
  onLeaving: () => void;
  onDone: () => void;
}> = ({ spec, onLeaving, onDone }) => {
  const still = useState(calm)[0];
  const [origin] = useState(() => centerOf(spec.from));
  const [radius] = useState(() =>
    Math.hypot(
      Math.max(origin.x, window.innerWidth - origin.x),
      Math.max(origin.y, window.innerHeight - origin.y),
    ),
  );
  const [clip, setClip] = useState(
    `circle(0px at ${origin.x}px ${origin.y}px)`,
  );
  const [faded, setFaded] = useState(still);
  const [grown, setGrown] = useState(false);
  const [ready, setReady] = useState(!spec.until);
  const [phase, setPhase] = useState<'grow' | 'show' | 'leave'>('grow');
  const left = useRef(false);
  const timers = useRef<Array<number>>([]);
  const later = (fn: () => void, ms: number) =>
    timers.current.push(window.setTimeout(fn, ms));

  const leave = useCallback(() => {
    if (left.current) return;
    left.current = true;
    setPhase('leave');
    onLeaving();
    spec.then?.();
    const target = spec.into?.() ?? null;
    if (!still && target && onScreen(target)) {
      const { x, y } = centerOf(target);
      // A beat for the words to go first, then the color draws back into its place
      later(() => setClip(`circle(0px at ${x}px ${y}px)`), 120);
      // A soft landing as it reaches its place
      later(sound.land, 120 + LEAVE_MS * 0.75);
    } else {
      setFaded(true);
    }
    later(onDone, still ? 220 : LEAVE_MS + 140);
  }, [spec, still, onLeaving, onDone]);

  useEffect(() => {
    const raf = requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        setClip(`circle(${radius + 2}px at ${origin.x}px ${origin.y}px)`);
        setFaded(false);
      }),
    );
    const grow = window.setTimeout(() => setGrown(true), still ? 160 : GROW_MS);
    // Air under the color as it fills; a list made gets its whole arpeggio here
    if (spec.kind === 'made') sound.made();
    else if (spec.kind === 'buy') sound.buying();
    let live = true;
    spec.until?.then(
      () => live && setReady(true),
      () => live && leave(),
    );
    const all = timers.current;
    return () => {
      live = false;
      cancelAnimationFrame(raf);
      window.clearTimeout(grow);
      all.forEach((t) => window.clearTimeout(t));
    };
    // Once, as it mounts
  }, []);

  useEffect(() => {
    if (phase === 'grow' && grown && ready) {
      setPhase('show');
      // The picture plays: the chord that says it's done
      if (spec.kind === 'add') sound.added();
      else if (spec.kind === 'buy') sound.bought();
    }
  }, [phase, grown, ready, spec.kind]);

  useEffect(() => {
    if (phase !== 'show') return;
    const t = window.setTimeout(leave, HOLD_MS);
    return () => window.clearTimeout(t);
  }, [phase, leave]);

  return createPortal(
    <div
      className="wish-theme fixed inset-0 z-[60] cursor-pointer"
      style={{ backgroundColor: 'transparent' }}
      onClick={leave}
      role="status"
      aria-live="polite"
    >
      <div
        className="absolute inset-0 text-(--w-cream)"
        style={{
          backgroundColor: PETAL,
          clipPath: still ? undefined : clip,
          opacity: faded ? 0 : 1,
          transition: still
            ? 'opacity 180ms ease-out'
            : phase === 'leave'
              ? `clip-path ${LEAVE_MS}ms cubic-bezier(0.6, 0, 0.3, 1), opacity 360ms ease-out`
              : `clip-path ${GROW_MS}ms cubic-bezier(0.3, 0.7, 0.2, 1), opacity 200ms ease-out`,
        }}
      >
        <div
          className={cn(
            'wish-moment grid place-items-center h-full',
            phase !== 'grow' && ready && 'is-shown',
            phase === 'leave' && 'is-leaving',
          )}
        >
          <span className="sr-only">{LABELS[spec.kind](spec.count ?? 1)}</span>
          {spec.kind === 'buy' ? (
            <Got />
          ) : spec.kind === 'add' ? (
            <Added count={spec.count ?? 1} />
          ) : (
            <Made />
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};

// ---- notes: a quiet word that something took ----

const NoteContext = createContext<(text: ReactNode) => void>(() => {});

/** Says, for a moment, under the top bar, that something took: "saved", "added 3 things" */
export const useNote = () => useContext(NoteContext);

const NOTE_MS = 2400;

const Note: FC<{ text: ReactNode; leaving: boolean }> = ({ text, leaving }) => (
  <div
    role="status"
    className={cn(
      'wish-note flex items-center gap-2.5 pl-2 pr-4 py-2 rounded-full bg-(--w-ink) text-(--w-cream) text-[0.95rem] leading-none shadow-lg',
      leaving && 'is-leaving',
    )}
  >
    <span className="grid place-items-center size-6 rounded-full bg-(--w-cream)/15 text-[0.6rem]">
      <FontAwesomeIcon icon={faCheck} className="wish-tick" />
    </span>
    {text}
  </div>
);

// ---- the provider ----

/** Moments and notes for every Wishlist page; they outlive a page, so they can span a move */
export const MotionProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const [moment, setMoment] = useState<(MomentSpec & { id: number }) | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{
    id: number;
    text: ReactNode;
    leaving: boolean;
  } | null>(null);
  const count = useRef(0);

  const play = useCallback((spec: MomentSpec) => {
    count.current += 1;
    setMoment({ ...spec, id: count.current });
    setBusy(true);
  }, []);

  const say = useCallback((text: ReactNode) => {
    count.current += 1;
    setNote({ id: count.current, text, leaving: false });
  }, []);

  useEffect(() => {
    if (!note || note.leaving) return;
    const t = window.setTimeout(
      () => setNote((n) => (n?.id === note.id ? { ...n, leaving: true } : n)),
      NOTE_MS,
    );
    return () => window.clearTimeout(t);
  }, [note]);

  useEffect(() => {
    if (!note?.leaving) return;
    const t = window.setTimeout(
      () => setNote((n) => (n?.id === note.id ? null : n)),
      260,
    );
    return () => window.clearTimeout(t);
  }, [note]);

  const leaving = useCallback(() => setBusy(false), []);
  const done = useCallback(() => setMoment(null), []);

  return (
    <MomentContext.Provider value={{ play, busy }}>
      <NoteContext.Provider value={say}>
        {children}
        {moment && (
          <Moment
            key={moment.id}
            spec={moment}
            onLeaving={leaving}
            onDone={done}
          />
        )}
        {note &&
          createPortal(
            <div
              className="wish-theme pointer-events-none fixed inset-x-0 top-[calc(max(1rem,env(safe-area-inset-top))+3.5rem)] z-[55] flex justify-center px-4"
              style={{ backgroundColor: 'transparent' }}
            >
              <Note key={note.id} text={note.text} leaving={note.leaving} />
            </div>,
            document.body,
          )}
      </NoteContext.Provider>
    </MomentContext.Provider>
  );
};
