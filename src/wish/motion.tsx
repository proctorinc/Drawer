// Wishlist's motion: the few moments that fill the screen (buying something, a list made),
// the quiet notes that say something took, and small marks that let a card know it was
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
import { MARK } from './brand';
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

// ---- a moment: the screen fills, says what happened, and goes ----

export type MomentSpec = {
  /** Where the color grows out of: the button pressed. The middle of the screen without one. */
  from?: Element | null;
  /** Where it shrinks back into once it's said its piece, if that's on screen; else it fades */
  into?: () => Element | null;
  /** Ink with cream words (buying), or the card's cream with deep words (a list made) */
  tone?: 'ink' | 'cream';
  /** A check drawn in a ring, or the app's flower turning into place */
  glyph?: 'check' | 'flower';
  title: ReactNode;
  /** The thing itself, in italics under the title */
  name?: ReactNode;
  sub?: ReactNode;
  /** The check waits on this; if it fails, the moment just leaves */
  until?: Promise<unknown>;
  /** Things put on a list, not bought: the adding sound, not the till */
  kind?: 'buy' | 'add';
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
const HOLD_MS = 1100;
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

const Glyph: FC<{ glyph: 'check' | 'flower' }> = ({ glyph }) =>
  glyph === 'flower' ? (
    <img src={MARK} alt="" className="wish-moment-flower size-16" />
  ) : (
    <svg
      viewBox="0 0 64 64"
      className="size-16"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle
        className="wish-moment-ring"
        cx="32"
        cy="32"
        r="29"
        strokeWidth="1.5"
        pathLength={1}
        transform="rotate(-90 32 32)"
      />
      <path
        className="wish-moment-check"
        d="M20.5 33.5l7.5 7.5 15.5-17"
        strokeWidth="2.5"
        pathLength={1}
      />
    </svg>
  );

const Moment: FC<{
  spec: MomentSpec;
  onLeaving: () => void;
  onDone: () => void;
}> = ({ spec, onLeaving, onDone }) => {
  const tone = spec.tone ?? 'ink';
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
    if (spec.glyph === 'flower') sound.made();
    else if (spec.kind !== 'add') sound.buying();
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
      // The check draws: the chord that says it's done
      if ((spec.glyph ?? 'check') === 'check')
        if (spec.kind === 'add') sound.added();
        else sound.bought();
    }
  }, [phase, grown, ready, spec.glyph]);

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
        className={cn(
          'absolute inset-0',
          tone === 'ink'
            ? 'bg-(--w-ink) text-(--w-cream)'
            : 'bg-(--w-card) text-(--w-deep)',
        )}
        style={{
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
            'wish-moment flex flex-col items-center justify-center gap-3 h-full px-8 text-center',
            phase !== 'grow' && ready && 'is-shown',
            phase === 'leave' && 'is-leaving',
          )}
        >
          <Glyph glyph={spec.glyph ?? 'check'} />
          <p className="wish-moment-line pt-2 text-[2.6rem] leading-[1.02] text-balance">
            {spec.title}
          </p>
          {spec.name && (
            <p className="wish-moment-line max-w-md text-xl leading-snug italic line-clamp-3 break-words">
              {spec.name}
            </p>
          )}
          {spec.sub && (
            <p className="wish-moment-line pt-1 text-sm opacity-70">
              {spec.sub}
            </p>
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
