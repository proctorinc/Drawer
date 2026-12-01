import { useEffect } from 'react';
import { Link, Outlet } from '@tanstack/react-router';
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

const Masthead = () => (
  <header className="flex flex-col gap-2 px-6 pt-[max(1rem,env(safe-area-inset-top))]">
    <div className="flex items-center justify-between gap-3">
      <Link to="/mini" className="flex items-center gap-2">
        <img src={MARK} alt="" className="size-9 -rotate-3" />
        <span className="font-accent font-bold text-3xl leading-none lowercase">
          {BRAND}
        </span>
      </Link>
      <nav className="flex">
        <NavLink to="/mini" label="today" />
        <NavLink to="/mini/archive" label="archive" />
      </nav>
    </div>
    {/* A newspaper's double rule under the masthead */}
    <div className="border-y-2 border-ink h-1.5" />
    <p className="text-sm text-pencil text-center">
      the nyt mini, a month late
    </p>
  </header>
);

/**
 * Late Edition's own frame: its masthead and nav instead of the Daily Doodle's, and
 * none of the doodle app's navbar, snow or popups. Signing in is still the app's.
 */
const LateEditionShell = () => {
  useTabBrand();

  return (
    <AuthRoute>
      <div className="paper flex justify-center min-h-dvh overflow-x-clip">
        <div className="flex flex-col w-full max-w-md">
          <Masthead />
          <main className="flex flex-col flex-grow items-center gap-6 px-6 pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] animate-rise">
            <Outlet />
          </main>
        </div>
      </div>
    </AuthRoute>
  );
};

export default LateEditionShell;
