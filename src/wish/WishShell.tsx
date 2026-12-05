import { useEffect, useState } from 'react';
import { Link, Outlet } from '@tanstack/react-router';
import { SignIn } from '@clerk/react';
import { BRAND, MARK } from './brand';
import { Kicker, Loading, Message } from './ui';
import type { FormEvent, ReactNode } from 'react';
import useAuth from '@/auth/hooks/useAuth';
import Button from '@/components/Button';
import { useTabIcon } from '@/components/logo/BrandProvider';
import { Config } from '@/config/Config';

/** The tab shows Wishlist's name and mark while you're here, and the app's after */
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
      <Kicker>one last thing</Kicker>
      <label
        htmlFor="wish-username"
        className="font-accent font-bold text-4xl leading-none"
      >
        what should friends call you?
      </label>
      <input
        id="wish-username"
        autoFocus
        autoComplete="username"
        value={username}
        onChange={(e) => setUsername(e.target.value.toLowerCase())}
        className="w-full px-4 py-3 bg-white border-2 border-ink rounded-sketch-alt text-xl outline-none focus:bg-butter/30"
        required
      />
      {error && <Message error>{error}</Message>}
      <Button type="submit" disableLoad disabled={!username || saving}>
        save
      </Button>
    </form>
  );
};

/** Wishlist's own door: signing in (or up) happens right here */
const SignInGate = ({ children }: { children: ReactNode }) => {
  const { isAuthenticated, isSignedIn, needsProfile, isFetching } = useAuth();

  if (isAuthenticated) return children;
  if (needsProfile) return <PickUsername />;
  // No Clerk under DEV_AUTH_BYPASS: you're signed in as the dev user once /me answers
  if (!isFetching && !isSignedIn && !Config.DEV_AUTH_BYPASS)
    return (
      <div className="flex flex-col items-center gap-4 w-full pt-2">
        <p className="font-accent font-bold text-3xl text-center leading-none">
          sign in to see and share wishlists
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
 * Wishlist's own frame: its masthead, sign-in and loading instead of the Daily Doodle's,
 * and none of the doodle app's navbar or popups. The account is the app's.
 */
const WishShell = () => {
  useTabBrand();
  return (
    <div className="wish-paper flex justify-center min-h-svh text-ink">
      <div className="flex flex-col w-full max-w-md">
        <header className="flex items-center px-4 pt-[max(0.9rem,env(safe-area-inset-top))] pb-3">
          <Link to="/wish" className="flex items-center gap-2.5">
            <img src={MARK} alt="" className="size-9 -rotate-6" />
            <span className="font-cursive font-bold text-[2.1rem] leading-none">
              {BRAND.toLowerCase()}
            </span>
          </Link>
        </header>
        <main className="flex flex-col flex-1 items-center px-4 pt-2 animate-rise">
          <SignInGate>
            <Outlet />
          </SignInGate>
        </main>
      </div>
    </div>
  );
};

export default WishShell;
