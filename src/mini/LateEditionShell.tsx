import { useEffect, useLayoutEffect, useState } from 'react';
import { Link, Outlet, useRouterState } from '@tanstack/react-router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faCalendarDay,
  faClockRotateLeft,
  faQuestion,
  faStar,
} from '@fortawesome/free-solid-svg-icons';
import { format, parseISO } from 'date-fns';
import { AboutModal, hasSeenAbout } from './About';
import {
  useHasCatchUp,
  useMini,
  useMiniMembership,
  useSendNotJoinedToJoin,
} from './api';
import { BRAND, MARK, SPECIAL_NAME } from './brand';
import JoinScreen from './JoinScreen';
import { MiniLoading, MiniMessage } from './MiniMessage';
import SignInGate from './SignInGate';
import { PlayingProvider, useIsPlaying } from './playing';
import type { FC } from 'react';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import useAuth from '@/auth/hooks/useAuth';
import { useTabIcon } from '@/components/logo/BrandProvider';
import { cn } from '@/utils';

/** The wordmark's face, for when the app came in through index.html rather than mini.html */
const FONTS_URL =
  'https://fonts.googleapis.com/css2?family=Playfair+Display:wght@900&display=swap';

/**
 * The tab shows Late Edition's name and mark while you're here, and the app's after.
 * mini.html already starts that way; this covers arriving from inside the doodle app.
 */
const useTabBrand = () => {
  useTabIcon(MARK);
  useEffect(() => {
    const title = document.title;
    document.title = BRAND;
    if (!document.querySelector(`link[href="${FONTS_URL}"]`)) {
      const fonts = document.createElement('link');
      fonts.rel = 'stylesheet';
      fonts.href = FONTS_URL;
      document.head.appendChild(fonts);
    }
    return () => {
      document.title = title;
    };
  }, []);
};

const TABS = [
  { to: '/mini', label: 'today', icon: faCalendarDay },
  { to: '/mini/archive', label: 'archive', icon: faClockRotateLeft },
] as const;

/** A section of the paper in the bottom bar: just its icon, inked on the bar */
const TabLink: FC<{
  to: (typeof TABS)[number]['to'];
  label: string;
  icon: IconDefinition;
  active: boolean;
  /** A red dot on the icon: something there wants you */
  dot?: boolean;
}> = ({ to, label, icon, active, dot }) => (
  <Link
    to={to}
    aria-label={dot ? `${label}, one to catch up on` : label}
    title={label}
    aria-current={active ? 'page' : undefined}
    className="relative grid place-items-center w-12 h-9 mx-auto active:scale-90 transition-[scale] duration-300 ease-[var(--ease-spring)]"
  >
    <FontAwesomeIcon
      icon={icon}
      className={cn(
        'text-lg transition-colors duration-300',
        active ? 'text-ink' : 'text-paper',
      )}
    />
    {dot && (
      <span
        aria-hidden="true"
        className="absolute top-0.5 right-2 size-2.5 bg-coral border-2 border-ink rounded-full"
      />
    )}
  </Link>
);

/** Whether the bottom bar is up: see BottomNav */
const useNavShowing = () => {
  // Asking whether you've joined has to wait until you're signed in
  const { isAuthenticated } = useAuth();
  const joined =
    useMiniMembership({ enabled: isAuthenticated }).data?.joined === true;
  const playing = useIsPlaying();
  return isAuthenticated && joined && !playing;
};

/**
 * Today's and the archive in a small ink bar floating at the bottom, in thumb's reach,
 * like the Daily Doodle's: a butter blob slides under the page you're on. Only once you've
 * joined (before that there's nowhere to go), and never mid-solve: then there's nothing to
 * tap away to and the grid gets the room.
 */
const BottomNav = () => {
  const pathname = useRouterState({
    select: (state) => state.location.pathname.replace(/\/$/, ''),
  });
  const activeTab = TABS.findIndex((tab) => tab.to === pathname);
  const hasCatchUp = useHasCatchUp();

  return (
    // Floats over the page, which scrolls on under it and shows around its edges
    <div className="absolute inset-x-0 bottom-0 flex justify-center pb-[max(14px,env(safe-area-inset-bottom))] pointer-events-none animate-rise">
      <nav
        aria-label="sections"
        // Wider than its buttons, which sit in the middle of equal halves
        className="pointer-events-auto relative grid grid-cols-2 items-center w-48 p-1.5 bg-ink rounded-[22px_18px_24px_20px/20px_24px_18px_22px] shadow-pencil"
      >
        <span
          aria-hidden="true"
          className={cn(
            'absolute top-1.5 left-[calc(25%-1.5rem+0.1875rem)] w-12 h-9 pointer-events-none bg-butter rounded-[45%_55%_40%_60%/55%_45%_60%_40%] transition-[translate,scale,opacity] duration-500 ease-[var(--ease-spring)]',
            activeTab === -1 && 'scale-50 opacity-0',
          )}
          // Starts centered in the left half (the bar's padding shifts the halves'
          // centers in by a little); each step is half the bar, less its padding
          style={{
            translate: `calc(${Math.max(activeTab, 0)} * (6rem - 0.375rem)) 0`,
          }}
        />
        {TABS.map((tab, i) => (
          <TabLink
            key={tab.to}
            {...tab}
            active={i === activeTab}
            dot={tab.to === '/mini/archive' && hasCatchUp}
          />
        ))}
      </nav>
    </div>
  );
};

/**
 * The question mark: how Late Edition works, beyond playing a puzzle (that has its own
 * rules, under the start button). Opens by itself the first time you're on the front
 * page or the archive in this browser.
 */
const AboutButton = () => {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const onMainPage = /^\/mini(\/archive)?\/?$/.test(pathname);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (onMainPage && !hasSeenAbout()) setOpen(true);
  }, [onMainPage]);

  return (
    <>
      <button
        type="button"
        aria-label="how late edition works"
        title="how late edition works"
        onClick={() => setOpen(true)}
        className="press grid place-items-center size-8 ml-1 bg-white border-2 border-ink rounded-full shadow-pencil-sm text-sm cursor-pointer hover:-rotate-6"
      >
        <FontAwesomeIcon icon={faQuestion} />
      </button>
      {open && <AboutModal onClose={() => setOpen(false)} />}
    </>
  );
};

/** The question mark, once you've joined: before that the join screen says it all */
const Nav = () => {
  const joined = useMiniMembership().data?.joined === true;
  if (!joined) return null;
  return <AboutButton />;
};

/** The day of the puzzle page you're on (/mini/2026-11-29), or null on any other page */
const usePuzzleDay = () =>
  useRouterState({
    select: (state) =>
      /^\/mini\/(\d{4}-\d{2}-\d{2})\/?$/.exec(state.location.pathname)?.[1] ??
      null,
  });

/**
 * On a puzzle, the masthead just says which day's it is: no nav or question mark to tap
 * away to mid-solve. The wordmark is the one way back (and asks first while you're solving).
 */
const PuzzleDate: FC<{ day: string }> = ({ day }) => {
  const special = useMini(day).data?.special === true;
  return (
    <span className="flex items-center gap-2 font-accent font-bold text-xl leading-none whitespace-nowrap">
      {special && (
        <span
          title={SPECIAL_NAME}
          className="grid place-items-center size-7 bg-gold text-ink border-2 border-ink rounded-full text-xs"
        >
          <FontAwesomeIcon icon={faStar} />
          <span className="sr-only">{SPECIAL_NAME}</span>
        </span>
      )}
      {format(parseISO(day), 'EEE, MMM d').toLowerCase()}
    </span>
  );
};

const Masthead = () => {
  // Asking whether you've joined has to wait until you're signed in
  const { isAuthenticated } = useAuth();
  const puzzleDay = usePuzzleDay();
  return (
    <header className="flex flex-col gap-2 px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <div className="flex items-center justify-between gap-3">
        <Link to="/mini" className="flex items-center gap-2.5">
          <img src={MARK} alt="" className="size-8 -rotate-3" />
          <span className="font-headline font-black text-[1.5rem] leading-none tracking-tight whitespace-nowrap">
            {BRAND}
          </span>
        </Link>
        {isAuthenticated &&
          (puzzleDay ? <PuzzleDate day={puzzleDay} /> : <Nav />)}
      </div>
      {/* A newspaper's rule under the masthead: thick over thin */}
      <div className="h-[7px] border-t-[3px] border-b border-ink" />
    </header>
  );
};

/**
 * Holds the page still at the screen's height, like the drawing desk: it can't scroll, so
 * the browser's toolbars never slide away and resize it mid-puzzle. Pages that need more
 * room scroll inside it.
 */
const useFixedPage = () => {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const { overflow, overscrollBehaviorY } = root.style;
    root.style.overflow = 'hidden';
    root.style.overscrollBehaviorY = 'none';
    return () => {
      root.style.overflow = overflow;
      root.style.overscrollBehaviorY = overscrollBehaviorY;
    };
  }, []);
};

/** The page you asked for once you've joined, and the way in until then */
const Pages = () => {
  useSendNotJoinedToJoin();
  const membership = useMiniMembership();

  if (membership.data)
    return membership.data.joined ? <Outlet /> : <JoinScreen />;
  if (membership.isError)
    return <MiniMessage error>{membership.error.message}</MiniMessage>;
  return <MiniLoading />;
};

/**
 * Late Edition's own frame: its masthead, nav, sign-in and loading instead of the Daily
 * Doodle's, and none of the doodle app's navbar, snow or popups. The account is the app's.
 */
const Frame = () => {
  const navShowing = useNavShowing();

  return (
    // The height with the browser's toolbars showing, which doesn't change as they move
    <div className="crossword-paper flex justify-center h-svh overflow-hidden overscroll-none text-ink">
      <div className="relative flex flex-col w-full max-w-md h-full">
        <Masthead />
        <main
          className={cn(
            'flex flex-col flex-1 min-h-0 items-center px-4 pt-3 animate-rise',
            // With the bar up, pages run to the screen's bottom under it and pad their
            // scroll's end by --nav-room (the bar's height and its gap) to clear it
            navShowing
              ? 'pb-0 [--nav-room:calc(3.75rem+max(14px,env(safe-area-inset-bottom)))]'
              : 'pb-[max(0.75rem,env(safe-area-inset-bottom))]',
          )}
        >
          <SignInGate>
            <Pages />
          </SignInGate>
        </main>
        {navShowing && <BottomNav />}
      </div>
    </div>
  );
};

const LateEditionShell = () => {
  useTabBrand();
  useFixedPage();

  return (
    <PlayingProvider>
      <Frame />
    </PlayingProvider>
  );
};

export default LateEditionShell;
