// Which sheet is open lives in the page's URL, as ?sheet=<key>: opening one is a step in
// the browser's history, so its back button closes the sheet, and a link with the key
// opens it. The keys: add, gift (the add sheets), item-<id> (a thing opened up), setup
// (things just added, gone through in turn), questions (answering them), setting-<name>
// (a list setting, on a phone).
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useRouter, useRouterState } from '@tanstack/react-router';

declare module '@tanstack/history' {
  interface HistoryState {
    /** The sheet this history entry was pushed to open, from inside the app */
    wishSheet?: string;
  }
}

/** The search of every page that has sheets */
export type SheetSearch = { sheet?: string };

/** The sheet param, read loosely for a route's validateSearch */
export const sheetParam = (search: Record<string, unknown>): SheetSearch => ({
  sheet:
    typeof search.sheet === 'string' && search.sheet ? search.sheet : undefined,
});

const sheetIn = (search: unknown) => {
  const sheet = (search as SheetSearch | undefined)?.sheet;
  return typeof sheet === 'string' ? sheet : undefined;
};

/**
 * A sheet (or a few, picked by key) whose being open is in the URL. `shown` is the key
 * that's up, and stays up while its sheet slides away; `gone` says the URL let go of it
 * (the back button) and its sheet should leave now, unasked. Call `open` to open one, and
 * `closed` from the sheet's onClose once it's gone: if opening it pushed the history entry
 * that entry is popped, so going back doesn't open it again; otherwise (it came in on a
 * link) the key is just taken out of the URL.
 */
export const useSheetParam = (owns: string | ((sheet: string) => boolean)) => {
  const navigate = useNavigate();
  const router = useRouter();
  const ownsRef = useRef(owns);
  ownsRef.current = owns;
  const mine = (sheet: string | undefined) =>
    sheet !== undefined &&
    (typeof ownsRef.current === 'string'
      ? sheet === ownsRef.current
      : ownsRef.current(sheet))
      ? sheet
      : null;
  // Only its own keys: a page of things doesn't all redraw when one of them opens
  const inUrl = useRouterState({
    select: (s) => mine(sheetIn(s.location.search)),
  });

  const [shown, setShown] = useState<string | null>(inUrl);
  const shownRef = useRef(shown);
  shownRef.current = shown;
  // Opened from the URL (forward, or a link within the app): up it comes
  useEffect(() => {
    if (inUrl) setShown(inUrl);
  }, [inUrl]);

  const open = useCallback(
    (key?: string) => {
      const sheet = key ?? (typeof owns === 'string' ? owns : undefined);
      if (!sheet) return;
      void navigate({
        to: '.',
        search: (prev: Record<string, unknown>) => ({ ...prev, sheet }),
        state: (prev: object) => ({ ...prev, wishSheet: sheet }),
        // A sheet opens over the page where it is: the page stays put behind it
        resetScroll: false,
      } as never);
    },
    [navigate, owns],
  );

  const closed = useCallback(() => {
    const { search, state } = router.state.location;
    const now = sheetIn(search);
    // The URL moved on already (back, or forward to another sheet): follow it
    if (now !== shownRef.current) {
      setShown(mine(now));
      return;
    }
    setShown(null);
    if (state.wishSheet === now) router.history.back();
    else
      void navigate({
        to: '.',
        search: ({ sheet: _, ...prev }: Record<string, unknown>) => prev,
        replace: true,
        resetScroll: false,
      } as never);
  }, [navigate, router]);

  return { shown, gone: shown !== null && inUrl !== shown, open, closed };
};
