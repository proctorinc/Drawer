/**
 * Going back in Wishlist goes up: each page has one page it backs out to, wherever you
 * came from. A list backs out to all your lists, a list's settings to the list, making a
 * list to all your lists.
 *
 * Two halves:
 * - Landing straight on a page (a shared link, a new tab) seeds the tab's history with the
 *   page's parents first, so the browser's own back lands on the parent instead of
 *   leaving. That runs once, before the router starts (`seedWishHistory`, from main.tsx).
 * - The header's back button (`useWishBack`) goes to the parent: back through history when
 *   the entry before this page is the parent (so history doesn't pile up), a new entry
 *   otherwise.
 *
 * Parents key off the pathname alone, so search params and the extra entries a sheet
 * pushes on the same page don't change where back goes.
 */
import { useCallback, useEffect } from 'react';
import { useRouter, useRouterState } from '@tanstack/react-router';

/** TanStack Router's own place in history, kept on each entry's state */
const INDEX = '__TSR_index';
/** Which page each place in this tab's history is, by that index */
const TRAIL = 'wish-back-trail';

const trim = (path: string) => path.replace(/\/+$/, '') || '/';

/** The page a Wishlist page backs out to, or null for the home page (and anything else) */
export const parentOf = (pathname: string): string | null => {
  const path = trim(pathname);
  if (!path.startsWith('/wish/')) return null;
  // /wish/new, /wish/$id → /wish; /wish/$id/settings → /wish/$id; deeper → one up
  return path.slice(0, path.lastIndexOf('/'));
};

/** A page's parents, the farthest first: /wish/x/settings → [/wish, /wish/x] */
export const parentsOf = (pathname: string): Array<string> => {
  const chain: Array<string> = [];
  for (let p = parentOf(pathname); p; p = parentOf(p)) chain.unshift(p);
  return chain;
};

type Trail = Record<number, string>;

const readTrail = (): Trail => {
  try {
    return JSON.parse(sessionStorage.getItem(TRAIL) ?? '{}') as Trail;
  } catch {
    return {};
  }
};

const writeTrail = (trail: Trail) => {
  try {
    sessionStorage.setItem(TRAIL, JSON.stringify(trail));
  } catch {
    // No storage (a private window): the button just makes new entries
  }
};

const randomKey = () => (Math.random() + 1).toString(36).substring(7);

/**
 * Landing straight on a Wishlist page that has parents puts them behind it in history:
 * /wish/x/settings becomes /wish, /wish/x, then /wish/x/settings (with its own search and
 * hash). Runs before the router reads history. A landing is an entry the router hasn't
 * marked yet; a reload, or coming back to the tab's own entries, keeps its history as is.
 */
export const seedWishHistory = () => {
  if (typeof window === 'undefined') return;
  const state = window.history.state as { key?: string } | null;
  if (state?.key) return;
  const { pathname, search, hash } = window.location;
  const parents = parentsOf(pathname);
  if (!parents.length) return;
  const trail: Trail = {};
  try {
    [...parents, pathname].forEach((path, index) => {
      const entry = { [INDEX]: index, key: randomKey() };
      const href = index === parents.length ? path + search + hash : path;
      if (index === 0) window.history.replaceState(entry, '', href);
      else window.history.pushState(entry, '', href);
      trail[index] = trim(path);
    });
  } catch {
    return;
  }
  writeTrail(trail);
};

/** Where you are in this tab's history, by the router's count */
const indexOf = (state: unknown) => {
  const index = (state as Record<string, unknown> | undefined)?.[INDEX];
  return typeof index === 'number' ? index : undefined;
};

/**
 * Back to the page's parent, or null on a page without one. Keeps the trail of pages this
 * tab has been through, which tells it whether the parent is just behind.
 */
export const useWishBack = () => {
  const router = useRouter();
  const pathname = useRouterState({
    select: (state) => trim(state.location.pathname),
  });
  const index = useRouterState({
    select: (state) => indexOf(state.location.state),
  });

  // Note each page as it's reached, at its place in history
  useEffect(() => {
    if (index === undefined) return;
    const trail = readTrail();
    if (trail[index] === pathname) return;
    trail[index] = pathname;
    writeTrail(trail);
  }, [index, pathname]);

  const parent = parentOf(pathname);
  const back = useCallback(() => {
    if (!parent) return;
    const at = indexOf(router.history.location.state);
    if (at !== undefined) {
      const trail = readTrail();
      // Past any entries a sheet pushed on this same page
      let i = at - 1;
      while (i >= 0 && trail[i] === pathname) i--;
      if (i >= 0 && trail[i] === parent) {
        router.history.go(i - at);
        return;
      }
    }
    void router.navigate({ href: parent });
  }, [router, parent, pathname]);

  return parent ? back : null;
};
