import { useState } from 'react';
import { SignIn } from '@clerk/react';
import { MARK } from './brand';
import { MiniLoading, MiniMessage } from './MiniMessage';
import { Kicker } from './paper';
import type { FC, FormEvent, ReactNode } from 'react';
import useAuth from '@/auth/hooks/useAuth';
import Button from '@/components/Button';
import { Config } from '@/config/Config';

/** Clerk's own card, as the Daily Doodle uses it, with Late Edition's mark on top */
const clerkAppearance = { options: { logoImageUrl: MARK } };

/** Signing in (or up) happens right here, and lands back on the page you came for */
const SignInCard = () => (
  <div className="flex flex-col items-center gap-4 w-full pt-2">
    <SignIn
      appearance={clerkAppearance}
      routing="hash"
      withSignUp
      fallbackRedirectUrl={window.location.pathname}
      signUpFallbackRedirectUrl={window.location.pathname}
    />
  </div>
);

/**
 * A brand-new account still needs a username. It's the same account as the Daily Doodle's,
 * which is how friends carry over, but nothing here has to say so.
 */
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
        htmlFor="mini-username"
        className="font-accent font-bold text-4xl leading-none"
      >
        what name goes on your byline?
      </label>
      <input
        id="mini-username"
        autoFocus
        autoComplete="username"
        value={username}
        onChange={(e) => setUsername(e.target.value.toLowerCase())}
        className="w-full px-4 py-3 bg-white border-2 border-ink rounded-sketch-alt text-xl outline-none focus:bg-butter/30"
        required
      />
      {error && <MiniMessage error>{error}</MiniMessage>}
      <Button type="submit" disableLoad disabled={!username || saving}>
        save
      </Button>
    </form>
  );
};

/**
 * Late Edition's door: its own sign-in and loading, so nobody passes through the Daily
 * Doodle's on the way in. The account is still the app's.
 */
const SignInGate: FC<{ children: ReactNode }> = ({ children }) => {
  const { isAuthenticated, isSignedIn, needsProfile, isFetching } = useAuth();

  if (isAuthenticated) return children;
  if (needsProfile) return <PickUsername />;
  // No Clerk under DEV_AUTH_BYPASS: you're signed in as the dev user once /me answers
  if (!isFetching && !isSignedIn && !Config.DEV_AUTH_BYPASS)
    return <SignInCard />;
  return <MiniLoading />;
};

export default SignInGate;
