import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import type { MiniArchive, MiniPuzzle, MiniSolve } from './types';
import { fetchAPI } from '@/api/apiClient';

export const miniKeys = {
  all: ['mini'] as const,
  today: ['mini', 'today'] as const,
  archive: ['mini', 'archive'] as const,
  one: (nytDate: string) => ['mini', 'puzzle', nytDate] as const,
};

/** A failed request, with its HTTP status so a 404 can read as "not there yet" */
export type MiniError = Error & { status: number };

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
      { status: response.status },
    );
    throw error;
  }
  return response.json();
}

export const isNotFound = (error: Error | null) =>
  (error as MiniError | null)?.status === 404;

/** A missing puzzle won't turn up by asking again */
const retry = (failures: number, error: Error) =>
  !isNotFound(error) && failures < 3;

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
  });

export const useMini = (nytDate: string) =>
  useQuery({
    queryKey: miniKeys.one(nytDate),
    queryFn: () => call<MiniPuzzle>('GET', `/crossword/${nytDate}`),
    retry,
  });

/** Records a finish. Only the first one counts, so the answer may be an earlier solve */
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
