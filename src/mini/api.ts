import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import type {
  MutationCacheNotifyEvent,
  QueryCacheNotifyEvent,
} from '@tanstack/react-query';
import type {
  MiniArchive,
  MiniFriends,
  MiniMembership,
  MiniPuzzle,
  MiniSolve,
  MiniTimes,
} from './types';
import { fetchAPI } from '@/api/apiClient';

// Everything lives under 'mini', so invalidating that refreshes it all
export const miniKeys = {
  all: ['mini'] as const,
  me: ['mini', 'me'] as const,
  friends: ['mini', 'friends'] as const,
  today: ['mini', 'today'] as const,
  archive: ['mini', 'archive'] as const,
  one: (nytDate: string) => ['mini', 'puzzle', nytDate] as const,
  times: (nytDate: string) => ['mini', 'times', nytDate] as const,
};

/**
 * A failed request, with its HTTP status so a 404 can read as "not there yet", and
 * notJoined when it was turned away for not having joined Late Edition
 */
export type MiniError = Error & { status: number; notJoined?: boolean };

async function call<T>(
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
): Promise<T> {
  const response = await fetchAPI(method, path, {
    body: body === undefined ? undefined : JSON.stringify(body),
    headers:
      body === undefined ? undefined : { 'Content-Type': 'application/json' },
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const error: MiniError = Object.assign(
      new Error(data.error ?? `Request failed (${response.status})`),
      { status: response.status, notJoined: data.notJoined === true },
    );
    throw error;
  }
  return response.json();
}

export const isNotFound = (error: unknown) =>
  (error as MiniError | null)?.status === 404;

const isNotJoined = (error: unknown) =>
  (error as MiniError | null)?.notJoined === true;

/** A missing puzzle won't turn up by asking again, and joining takes a tap */
const retry = (failures: number, error: Error) =>
  !isNotFound(error) && !isNotJoined(error) && failures < 3;

// ---- Joining ----

export const useMiniMembership = () =>
  useQuery({
    queryKey: miniKeys.me,
    queryFn: () => call<MiniMembership>('GET', '/crossword/me'),
    retry,
  });

export const useJoinMini = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => call<MiniMembership>('POST', '/crossword/join'),
    onSuccess: (membership) => {
      queryClient.setQueryData(miniKeys.me, membership);
      return queryClient.invalidateQueries({ queryKey: miniKeys.all });
    },
  });
};

/**
 * Anything turned away for not having joined (say, membership ended in another tab)
 * marks you as not joined, which puts the join screen up instead of an error
 */
export const useSendNotJoinedToJoin = () => {
  const queryClient = useQueryClient();
  useEffect(() => {
    const onEvent = (
      event: QueryCacheNotifyEvent | MutationCacheNotifyEvent,
    ) => {
      if (
        event.type === 'updated' &&
        event.action.type === 'error' &&
        isNotJoined(event.action.error)
      ) {
        queryClient.setQueryData<MiniMembership>(miniKeys.me, {
          joined: false,
          joinedAt: null,
        });
      }
    };
    const unsubscribeQueries = queryClient.getQueryCache().subscribe(onEvent);
    const unsubscribeMutations = queryClient
      .getMutationCache()
      .subscribe(onEvent);
    return () => {
      unsubscribeQueries();
      unsubscribeMutations();
    };
  }, [queryClient]);
};

/** Your friends who've joined; works before you have, to show who's in */
export const useMiniFriends = () =>
  useQuery({
    queryKey: miniKeys.friends,
    queryFn: () => call<MiniFriends>('GET', '/crossword/friends'),
    retry,
  });

// ---- Puzzles ----

export const useTodayMini = () =>
  useQuery({
    queryKey: miniKeys.today,
    queryFn: () => call<MiniPuzzle>('GET', '/crossword/today'),
    retry,
  });

export const useMiniArchive = () =>
  useQuery({
    queryKey: miniKeys.archive,
    queryFn: () => call<MiniArchive>('GET', '/crossword/archive'),
    retry,
  });

export const useMini = (nytDate: string) =>
  useQuery({
    queryKey: miniKeys.one(nytDate),
    queryFn: () => call<MiniPuzzle>('GET', `/crossword/${nytDate}`),
    retry,
  });

/** How often a live leaderboard asks again */
const LIVE_REFRESH_MS = 10_000;

/**
 * Who's finished a puzzle and who hasn't. Live, it keeps asking while the tab is
 * showing (react-query skips the interval in a background tab)
 */
export const useMiniTimes = (nytDate: string, { live = false } = {}) =>
  useQuery({
    queryKey: miniKeys.times(nytDate),
    queryFn: () => call<MiniTimes>('GET', `/crossword/${nytDate}/times`),
    retry,
    refetchInterval: live ? LIVE_REFRESH_MS : false,
  });

/**
 * Records a finish. Only the first one counts, so the answer may be an earlier solve.
 * Refreshes everything under 'mini', the puzzle's times included.
 */
export const useSaveMiniSolve = (nytDate: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (result: { seconds: number; assisted: boolean }) =>
      call<{ solve: MiniSolve }>('POST', `/crossword/${nytDate}/solve`, result),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: miniKeys.all }),
  });
};

// ---- Helpers ----

/** 75 → "1:15" */
export const formatSolveTime = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** "2026-11-01" → "sun, nov 1" */
export const formatDay = (day: string) =>
  format(parseISO(day), 'EEE, MMM d').toLowerCase();
