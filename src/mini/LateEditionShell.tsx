import { useEffect, useLayoutEffect, useState } from 'react';
import { Link, Outlet, useRouterState } from '@tanstack/react-router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faQuestion, faStar } from '@fortawesome/free-solid-svg-icons';
import { format, parseISO } from 'date-fns';
import { AboutModal, hasSeenAbout } from './About';
import { useMini, useMiniMembership, useSendNotJoinedToJoin } from './api';
import { BRAND, MARK, SPECIAL_NAME } from './brand';
import JoinScreen from './JoinScreen';
import { MiniLoading, MiniMessage } from './MiniMessage';
import SignInGate from './SignInGate';
import type { FC } from 'react';
import useAuth from '@/auth/hooks/useAuth';
import { useTabIcon } from '@/components/logo/BrandProvider';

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

/** A section of the paper: a word, circled in sky while you're on it */
const NavLink: FC<{ to: '/mini' | '/mini/archive'; label: string }> = ({
  to,
  label,
}) => (
  <Link
    to={to}
    activeOptions={{ exact: true }}
    // Solid white so the crossword behind doesn't grey them out; the page you're on in
    // the cursor's yellow, like the square you're on in a grid
    className="px-2.5 py-1 bg-white font-accent font-bold text-lg border-2 border-line rounded-full transition-colors hover:border-ink"
    activeProps={{ className: '!bg-butter !border-ink' }}
  >
    {label}
  </Link>
);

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

/** Today's and the archive, once you've joined: before that there's nowhere to go */
const Nav = () => {
  const joined = useMiniMembership().data?.joined === true;
  if (!joined) return null;
  return (
    <nav className="flex items-center">
      <NavLink to="/mini" label="today" />
      <NavLink to="/mini/archive" label="archive" />
      <AboutButton />
    </nav>
  );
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
const LateEditionShell = () => {
  useTabBrand();
  useFixedPage();

  return (
    // The height with the browser's toolbars showing, which doesn't change as they move
    <div className="crossword-paper flex justify-center h-svh overflow-hidden overscroll-none text-ink">
      <div className="flex flex-col w-full max-w-md h-full">
        <Masthead />
        <main className="flex flex-col flex-1 min-h-0 items-center px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] animate-rise">
          <SignInGate>
            <Pages />
          </SignInGate>
        </main>
      </div>
    </div>
  );
};

export default LateEditionShell;
