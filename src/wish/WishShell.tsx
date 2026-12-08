import { useEffect, useId, useState } from 'react';
import { Link, Outlet, useRouterState } from '@tanstack/react-router';
import { SignIn, useUser } from '@clerk/react';
import { faChevronLeft } from '@fortawesome/free-solid-svg-icons';
import { BRAND, MARK } from './brand';
import { useWishBack } from './back';
import { COVER_SLOT } from './Cover';
import {
  Button,
  ConfirmProvider,
  HEADER_ACTIONS,
  HEADER_BELOW,
  IconButton,
  Kicker,
  Loading,
  Message,
} from './ui';
import { useFriends, useHome, useList, usePrefetchLists } from './api';
import { MotionProvider } from './motion';
import { pressSound } from './sound';
import type { FormEvent, ReactNode } from 'react';
import useAuth from '@/auth/hooks/useAuth';
import { setClickSound } from '@/lib/buttonClicks';
import { fetchAPI } from '@/api/apiClient';
import { useTabIcon } from '@/components/logo/BrandProvider';
import { Config } from '@/config/Config';

/** Wishlist's page color, behind everything */
const PAGE = '#efd9cf';

/**
 * The tab shows Wishlist's name and mark while you're here, and the app's after. The page
 * color goes behind the whole window too (what shows when you scroll past the ends) and on
 * the browser's toolbar.
 */
const useTabBrand = () => {
  useTabIcon(MARK);
  useEffect(() => {
    const title = document.title;
    document.title = BRAND;
    const meta = document.querySelector('meta[name="theme-color"]');
    const toolbar = meta?.getAttribute('content');
    meta?.setAttribute('content', PAGE);
    document.documentElement.style.backgroundColor = PAGE;
    document.body.style.backgroundColor = PAGE;
    return () => {
      document.title = title;
      if (toolbar) meta?.setAttribute('content', toolbar);
      document.documentElement.style.backgroundColor = '';
      document.body.style.backgroundColor = '';
    };
  }, []);
};

/** The name on the sign-in account, if it has one, to start the name box with */
const useAccountName = Config.DEV_AUTH_BYPASS
  ? () => ''
  : () => {
      const { user } = useUser();
      return (
        [user?.firstName, user?.lastName].filter(Boolean).join(' ') ||
        user?.fullName ||
        ''
      );
    };

/** A brand-new account still needs a username: the same account as the other apps' */
const PickUsername = () => {
  const { createUser } = useAuth();
  const [username, setUsername] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      await createUser(username);
    } catch (err) {
      setError(err instanceof Error ? err.message : "couldn't save that name");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 w-full pt-4">
      <Kicker>one more thing</Kicker>
      <label htmlFor="wish-username" className="text-4xl leading-none">
        pick a username
      </label>
      <p className="text-(--w-soft)">it's how friends find you.</p>
      <input
        id="wish-username"
        autoFocus
        autoComplete="username"
        value={username}
        onChange={(e) => setUsername(e.target.value.toLowerCase())}
        className="wish-field text-xl"
        required
      />
      {error && <Message error>{error}</Message>}
      <Button type="submit" disabled={!username || saving} busy={saving}>
        save
      </Button>
    </form>
  );
};

/**
 * Wishlist uses real names, so friends and family know who's who: a first and last name,
 * saved on the account and shown wherever you are in Wishlist
 */
const AskFullName = () => {
  const { reloadUser } = useAuth();
  const accountName = useAccountName();
  const [name, setName] = useState(accountName);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const words = name.trim().split(/\s+/).filter(Boolean);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (words.length < 2) {
      setError('enter your first and last name');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const response = await fetchAPI('PUT', '/user/full-name', {
        body: JSON.stringify({ fullName: name }),
        headers: { 'Content-Type': 'application/json' },
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error ?? "couldn't save your name");
      }
      await reloadUser();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message.toLowerCase()
          : "couldn't save your name",
      );
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 w-full pt-6">
      <Kicker>welcome to wishlist</Kicker>
      <label htmlFor="wish-full-name" className="text-4xl leading-[1.05]">
        what's your <i>name</i>?
      </label>
      <p className="leading-relaxed text-(--w-soft)">
        so friends know whose list it is.
      </p>
      <input
        id="wish-full-name"
        autoFocus
        autoComplete="name"
        placeholder="first and last name"
        maxLength={80}
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          setError('');
        }}
        className="wish-field text-xl"
      />
      {error && <Message error>{error}</Message>}
      <Button type="submit" disabled={saving} busy={saving}>
        continue
      </Button>
    </form>
  );
};

/** Wishlist's own door: signing in (or up), then your real name, happen right here */
const SignInGate = ({ children }: { children: ReactNode }) => {
  const { user, isAuthenticated } = useAuth();
  if (isAuthenticated && user?.fullName) return <Ready>{children}</Ready>;
  // The door's questions keep to a phone's width, however wide the window
  return (
    <Narrow>
      <Door />
    </Narrow>
  );
};

/**
 * Signed in: hold the one loader until everything is in, so nothing loads after it goes.
 * That's your lists and your friends (for making a list) wherever you land, and the list
 * itself when you land on one. Every list on the home page is fetched ahead too, so
 * opening one doesn't load again. A failure lets the page through to say so.
 */
const Ready = ({ children }: { children: ReactNode }) => {
  const listId = useRouterState({
    select: (state) =>
      /^\/wish\/(?!(?:new|notifications)(?:\/|$))([^/]+)(?:\/settings)?\/?$/.exec(
        state.location.pathname,
      )?.[1],
  });
  const home = useHome();
  const friends = useFriends();
  const list = useList(listId ?? '', !!listId);
  const prefetchLists = usePrefetchLists();
  const data = home.data;
  useEffect(() => {
    if (data) prefetchLists([...data.mine, ...data.shared].map((l) => l.id));
    // Once per answer from the server, not per render
  }, [data]);

  if (home.isPending || friends.isPending || (listId && list.isPending))
    return <Loading />;
  return (
    <div className="flex flex-col flex-1 items-center w-full animate-rise">
      {children}
    </div>
  );
};

/** A column a phone wide, centered */
const Narrow = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-col items-center w-full max-w-md">{children}</div>
);

/** Whatever comes before the app: signing in, a username, your real name */
const Door = () => {
  const { isAuthenticated, isSignedIn, needsProfile, isFetching } = useAuth();
  if (isAuthenticated) return <AskFullName />;
  if (needsProfile) return <PickUsername />;
  // No Clerk under DEV_AUTH_BYPASS: you're signed in as the dev user once /me answers
  if (!isFetching && !isSignedIn && !Config.DEV_AUTH_BYPASS)
    return (
      <div className="flex flex-col items-center gap-5 w-full pt-4">
        <p className="text-3xl text-center leading-tight">
          sign in to see and share <i>wishlists</i>
        </p>
        <SignIn
          appearance={{ options: { logoImageUrl: MARK } }}
          routing="hash"
          withSignUp
          fallbackRedirectUrl={window.location.pathname}
          signUpFallbackRedirectUrl={window.location.pathname}
        />
      </div>
    );
  return <Loading />;
};

/**
 * The mark in one color, the text's, for over a cover picture: its center is a gap, so it
 * reads on any photo. Hidden until a cover shows (styles.css).
 */
const MonoMark = () => {
  const mask = useId();
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      className="wish-mark-mono size-7 [grid-area:1/1]"
    >
      <mask id={mask}>
        <rect width="32" height="32" fill="white" />
        <circle cx="16" cy="16" r="3.4" fill="black" />
        <circle cx="16" cy="16" r="2.1" fill="white" />
      </mask>
      <g fill="currentColor" mask={`url(#${CSS.escape(mask)})`}>
        {[0, 72, 144, 216, 288].map((turn) => (
          <ellipse
            key={turn}
            cx="16"
            cy="8.4"
            rx="4.7"
            ry="6.6"
            transform={`rotate(${turn} 16 16)`}
          />
        ))}
        <circle cx="16" cy="16" r="3.4" />
      </g>
    </svg>
  );
};

/** While Wishlist's showing, its own soft tap in place of the Doodle's pencil click */
const useWishClicks = () =>
  useEffect(() => {
    setClickSound(pressSound);
    return () => setClickSound(null);
  }, []);

/**
 * Wishlist's own frame: its masthead, sign-in and loading instead of the Daily Doodle's,
 * and none of the doodle app's navbar or popups. The account is the app's.
 */
const WishShell = () => {
  useTabBrand();
  useWishClicks();
  // The lists and the home page spread out on a wide screen; making and changing a
  // list are one question at a time, so they keep to a phone's width
  const wide = useRouterState({
    select: (state) => {
      const path = state.location.pathname.replace(/\/$/, '');
      return (
        path === '/wish' ||
        /^\/wish\/(?!(?:new|notifications)$)[^/]+$/.test(path)
      );
    },
  });
  // Settings spread into tabs and a panel on a wide screen; a phone's width on a phone
  const settings = useRouterState({
    select: (state) =>
      /^\/wish\/(?!new$)[^/]+\/settings\/?$/.test(state.location.pathname),
  });
  // Each page fades in as you move to it
  const path = useRouterState({ select: (state) => state.location.pathname });
  // Every page but the home page backs out to its parent, from the top bar
  const back = useWishBack();
  return (
    <ConfirmProvider>
      <MotionProvider>
        <div className="wish-theme relative flex justify-center min-h-svh">
          {/* A list's cover picture, across the whole window behind the top of the page */}
          <div id={COVER_SLOT} />
          <div className="relative flex flex-col w-full max-w-7xl">
            {/* The top bar stays put; a page can hang more under it (the list's name, once
              it's scrolled past). Over a cover it's see-through until the list scrolls up. */}
            <div className="wish-bar sticky top-0 z-30">
              <header className="flex items-center gap-2 px-4 sm:px-6 lg:px-8 pt-[max(1rem,env(safe-area-inset-top))] pb-2">
                {back && (
                  <IconButton
                    icon={faChevronLeft}
                    label="back"
                    onClick={back}
                    className="size-10 text-base"
                  />
                )}
                <Link
                  to="/wish"
                  className="wish-brand flex items-center gap-1.5"
                >
                  {/* The mark on its own, no circle: the name sits up beside it */}
                  <span className="grid place-items-center h-10 ml-1.5">
                    <img
                      src={MARK}
                      alt=""
                      className="wish-mark-color size-7 [grid-area:1/1]"
                    />
                    <MonoMark />
                  </span>
                  <span className="text-[22px] font-medium">
                    {BRAND.toLowerCase()}
                  </span>
                </Link>
                <div className="flex items-center gap-1.5 ml-auto">
                  {/* Each page's buttons land here; sized here so they all match */}
                  <div
                    id={HEADER_ACTIONS}
                    className="flex gap-1.5 *:size-10 *:text-base"
                  />
                </div>
              </header>
              <div id={HEADER_BELOW} />
            </div>
            <main className="flex flex-col flex-1 items-center px-4 sm:px-6 lg:px-8 pt-2">
              <SignInGate>
                <div
                  key={path}
                  className="wish-page flex flex-col flex-1 items-center w-full"
                >
                  {wide ? (
                    <Outlet />
                  ) : settings ? (
                    <div className="flex flex-col items-center w-full max-w-md md:max-w-5xl">
                      <Outlet />
                    </div>
                  ) : (
                    <Narrow>
                      <Outlet />
                    </Narrow>
                  )}
                </div>
              </SignInGate>
            </main>
          </div>
        </div>
      </MotionProvider>
    </ConfirmProvider>
  );
};

export default WishShell;
