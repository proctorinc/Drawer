import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { apiClient } from '@/api/apiClient';
import useAuth from '@/auth/hooks/useAuth';

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(window.atob(base64), (char) => char.charCodeAt(0));
}

function usesKey(subscription: PushSubscription, key: Uint8Array) {
  const current = subscription.options.applicationServerKey;
  if (!current) return false;
  const bytes = new Uint8Array(current);
  return bytes.length === key.length && bytes.every((b, i) => b === key[i]);
}

/**
 * The app this page is, by its path: each app (at its own address) has its own push
 * subscription and gets only its own notifications
 */
function currentApp() {
  const path = window.location.pathname;
  if (/^\/wish(\/|$)/.test(path)) return 'wishlist' as const;
  if (/^\/mini(\/|$)/.test(path)) return 'crossword' as const;
  return 'doodle' as const;
}

/**
 * Makes sure this browser is subscribed with the server's current VAPID key
 * and that the server has the subscription. A subscription made with a
 * different key can never receive pushes, so it is replaced.
 */
async function syncSubscription(registration: ServiceWorkerRegistration) {
  const key = urlBase64ToUint8Array(await apiClient.getVapidPublicKey());

  let subscription = await registration.pushManager.getSubscription();
  if (subscription && !usesKey(subscription, key)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: key,
  });

  await apiClient.subscribePush(subscription, currentApp());
  return subscription;
}

// Remembers, per device, that the user turned notifications off in the app, so
// the silent re-subscribe on open doesn't switch them back on. Storage can be
// unavailable (private mode, blocked site data); then we just don't remember.
const OPTED_OUT_KEY = 'drawer.push.optedOut';

function isOptedOut() {
  try {
    return localStorage.getItem(OPTED_OUT_KEY) === '1';
  } catch {
    return false;
  }
}

function setOptedOut(optedOut: boolean) {
  try {
    if (optedOut) localStorage.setItem(OPTED_OUT_KEY, '1');
    else localStorage.removeItem(OPTED_OUT_KEY);
  } catch {
    // Nothing to remember it in
  }
}

function errorMessage(err: unknown, fallback: string) {
  return err instanceof Error ? err.message : fallback;
}

interface NotificationContextType {
  isSupported: boolean;
  permission: NotificationPermission | null;
  subscription: PushSubscription | null;
  /** False until we've looked for this device's subscription, so it isn't mistaken for none */
  hasChecked: boolean;
  /** The user turned notifications off in the app on this device */
  optedOut: boolean;
  error: string | null;
  /** Whether this device ends up subscribed */
  subscribeToPush: () => Promise<boolean>;
  unsubscribeFromPush: () => Promise<void>;
}

const NotificationContext = createContext<NotificationContextType | undefined>(
  undefined,
);

const isSupported =
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window;

export const NotificationProvider = ({ children }: { children: ReactNode }) => {
  const { isAuthenticated } = useAuth();
  const [permission, setPermission] = useState<NotificationPermission | null>(
    isSupported ? Notification.permission : null,
  );
  const [subscription, setSubscription] = useState<PushSubscription | null>(
    null,
  );
  const [hasChecked, setHasChecked] = useState(!isSupported);
  const [optedOut, setOptedOutState] = useState(isOptedOut);
  const [error, setError] = useState<string | null>(null);

  const rememberOptOut = useCallback((value: boolean) => {
    setOptedOut(value);
    setOptedOutState(value);
  }, []);

  // Re-sync on every signed-in open: a subscription made with an old key,
  // never saved by the server, or dropped by the browser would otherwise stay
  // silent forever. Permission is already granted, so this never prompts.
  useEffect(() => {
    if (!isSupported || !isAuthenticated) return;

    (async () => {
      let registration = await navigator.serviceWorker.getRegistration();
      const existing = await registration?.pushManager.getSubscription();
      if (existing) setSubscription(existing);
      setHasChecked(true);
      if (Notification.permission !== 'granted') return;
      // Without a subscription, only recreate one the user hasn't turned off
      if (!existing && isOptedOut()) return;

      registration ??=
        await navigator.serviceWorker.register('/service-worker.js');
      setSubscription(await syncSubscription(registration));
    })().catch((err: unknown) => {
      setHasChecked(true);
      console.error('Failed to sync push subscription:', err);
    });
  }, [isAuthenticated]);

  const subscribeToPush = useCallback(async () => {
    setError(null);
    if (!isSupported) {
      setError('Push notifications are not supported in this browser.');
      return false;
    }

    try {
      const registration =
        await navigator.serviceWorker.register('/service-worker.js');

      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== 'granted') {
        setError('Notification permission not granted.');
        return false;
      }

      rememberOptOut(false);
      const sub = await syncSubscription(registration);
      setSubscription(sub);
      return !!sub;
    } catch (err) {
      setError(errorMessage(err, 'Failed to subscribe to push notifications.'));
      return false;
    }
  }, [rememberOptOut]);

  const unsubscribeFromPush = useCallback(async () => {
    setError(null);
    if (!isSupported) {
      setError('Push notifications are not supported in this browser.');
      return;
    }

    rememberOptOut(true);
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const sub = await registration?.pushManager.getSubscription();
      if (!sub) {
        setSubscription(null);
        return;
      }
      await sub.unsubscribe();
      setSubscription(null);
      await apiClient.unsubscribePush(sub.endpoint);
    } catch (err) {
      setError(
        errorMessage(err, 'Failed to unsubscribe from push notifications.'),
      );
    }
  }, [rememberOptOut]);

  return (
    <NotificationContext.Provider
      value={{
        isSupported,
        permission,
        subscription,
        hasChecked,
        optedOut,
        error,
        subscribeToPush,
        unsubscribeFromPush,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (context === undefined) {
    throw new Error(
      'useNotifications must be used within a NotificationProvider',
    );
  }
  return context;
}
