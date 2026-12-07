import { useSyncExternalStore } from 'react';

// Whether Wishlist is on this phone's home screen, and how to put it there. An iPhone
// only gets web notifications from the home screen, so there that comes first; Android
// gets them in the browser too, so there it's only a tip. Chrome and the like on Android
// say when they'll install it (`beforeinstallprompt`), and then a tap opens their own
// install dialog; nothing on an iPhone can, so there it's the steps.

/** The phone, as far as adding to the home screen goes */
export type Platform = 'ios' | 'android' | 'other';

export const platform = (ua = navigator.userAgent): Platform =>
  // iPads say they're Macs; a touch screen gives them away
  /iPhone|iPad|iPod/.test(ua) ||
  (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)
    ? 'ios'
    : /Android/.test(ua)
      ? 'android'
      : 'other';

/** Opened from the home screen, not a browser tab */
const standalone = () =>
  (typeof (window.matchMedia as unknown) === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches) ||
  (navigator as { standalone?: boolean }).standalone === true;

type InstallPrompt = Event & { prompt: () => Promise<void> };

let deferred: InstallPrompt | null = null;
let installed = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

// Caught as the app loads (it comes once, early), and kept for a tap
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallPrompt;
    changed();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installed = true;
    changed();
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/**
 * This phone and whether Wishlist is on its home screen. `prompt` is there when the
 * browser can install it from a tap; it can only be used once.
 */
export const useInstall = () => {
  const prompt = useSyncExternalStore(subscribe, () => deferred);
  const isInstalled = useSyncExternalStore(
    subscribe,
    () => installed || standalone(),
  );
  return {
    platform: platform(),
    installed: isInstalled,
    prompt: prompt
      ? async () => {
          await prompt.prompt();
          deferred = null;
          changed();
        }
      : undefined,
  };
};
