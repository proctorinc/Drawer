import { useEffect, useLayoutEffect } from 'react';
import { Link, Outlet } from '@tanstack/react-router';
import { useMiniMembership, useSendNotJoinedToJoin } from './api';
import JoinScreen from './JoinScreen';
import { MiniMessage } from './MiniMessage';
import type { FC } from 'react';
import AuthRoute from '@/auth/AuthRoute';
import { useTabIcon } from '@/components/logo/BrandProvider';

/** The mini crossword's own name: NYT Minis, run a month late */
export const BRAND = 'Late Edition';

/** The brand mark, a little crossword in ink, also the tab's icon */
const MARK = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 30"><rect x="1" y="1" width="28" height="28" rx="3" fill="#fff"/><rect x="1" y="1" width="10" height="10" fill="#2b2a33"/><rect x="19" y="19" width="10" height="10" fill="#2b2a33"/><path d="M11 1v28M19 1v28M1 11h28M1 19h28" stroke="#2b2a33" stroke-width="1.5"/><rect x="1" y="1" width="28" height="28" rx="3" fill="none" stroke="#2b2a33" stroke-width="2.5"/></svg>',
)}`;

/** The tab shows Late Edition's name and mark while you're here, and the app's after */
const useTabBrand = () => {
  useTabIcon(MARK);
  useEffect(() => {
    const title = document.title;
    document.title = BRAND;
    return () => {
      document.title = title;
    };
  }, []);
};

const NavLink: FC<{ to: '/mini' | '/mini/archive'; label: string }> = ({
  to,
  label,
}) => (
  <Link
    to={to}
    activeOptions={{ exact: true }}
    className="px-3 py-1 font-accent font-bold text-lg border-2 border-transparent rounded-full"
    activeProps={{ className: 'bg-sky border-ink' }}
  >
    {label}
  </Link>
);

/** The nav only shows once you've joined: before that there's nowhere to go */
const Masthead = () => {
  const joined = useMiniMembership().data?.joined === true;
  return (
    <header className="flex flex-col gap-1.5 px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <div className="flex items-center justify-between gap-3">
        <Link to="/mini" className="flex items-center gap-2">
          <img src={MARK} alt="" className="size-8 -rotate-3" />
          <span className="font-accent font-bold text-2xl leading-none lowercase">
            {BRAND}
          </span>
        </Link>
        {joined && (
          <nav className="flex">
            <NavLink to="/mini" label="today" />
            <NavLink to="/mini/archive" label="archive" />
          </nav>
        )}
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
  return <MiniMessage>loading…</MiniMessage>;
};

/**
 * Late Edition's own frame: its masthead and nav instead of the Daily Doodle's, and
 * none of the doodle app's navbar, snow or popups. Signing in is still the app's.
 */
const LateEditionShell = () => {
  useTabBrand();
  useFixedPage();

  return (
    <AuthRoute>
      {/* The height with the browser's toolbars showing, which doesn't change as they move */}
      <div className="paper flex justify-center h-svh overflow-hidden overscroll-none">
        <div className="flex flex-col w-full max-w-md h-full">
          <Masthead />
          <main className="flex flex-col flex-1 min-h-0 items-center px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] animate-rise">
            <Pages />
          </main>
        </div>
      </div>
    </AuthRoute>
  );
};

export default LateEditionShell;
