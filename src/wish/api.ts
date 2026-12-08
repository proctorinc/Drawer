import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminSees,
  Cover,
  ItemInput,
  LinkPreview,
  ListNotify,
  ListSettings,
  ListSummary,
  Notifications,
  Notify,
  WishList,
} from './types';
import type { User } from '@/api/Api';
import { fetchAPI } from '@/api/apiClient';
import { Config } from '@/config/Config';

// Everything lives under 'wish', so invalidating that refreshes it all
export const wishKeys = {
  all: ['wish'] as const,
  home: ['wish', 'home'] as const,
  friends: ['wish', 'friends'] as const,
  list: (id: string) => ['wish', 'list', id] as const,
  notifications: ['wish', 'notifications'] as const,
};

/** A failed request, with its HTTP status so a 404 can read as "not shared with you" */
export type WishError = Error & { status: number };

async function call<T>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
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
    const error: WishError = Object.assign(
      new Error(data.error ?? `Request failed (${response.status})`),
      { status: response.status },
    );
    throw error;
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}

export const isNotFound = (error: unknown) =>
  (error as WishError | null)?.status === 404;

/** The server said it isn't this person's to do */
export const isForbidden = (error: unknown) =>
  (error as WishError | null)?.status === 403;

const retry = (failures: number, error: Error) =>
  !isNotFound(error) && failures < 3;

export const useHome = () =>
  useQuery({
    queryKey: wishKeys.home,
    queryFn: () =>
      call<{ mine: Array<ListSummary>; shared: Array<ListSummary> }>(
        'GET',
        '/wishlist/lists',
      ),
    retry,
  });

/** Your friends, to pick who runs or sees a list */
export const useFriends = () =>
  useQuery({
    queryKey: wishKeys.friends,
    queryFn: async () =>
      (await call<{ friends: Array<User> }>('GET', '/wishlist/friends'))
        .friends,
  });

const listQuery = (id: string) => ({
  queryKey: wishKeys.list(id),
  queryFn: () => call<WishList>('GET', `/wishlist/lists/${id}`),
  retry,
  // Claims change under you while you shop: check back now and then
  staleTime: 15_000,
});

export const useList = (id: string, enabled = true) =>
  useQuery({ ...listQuery(id), refetchInterval: 30_000, enabled });

/** Fetch lists ahead, so opening one shows it straight away */
export const usePrefetchLists = () => {
  const queryClient = useQueryClient();
  return (ids: Array<string>) =>
    ids.forEach((id) => void queryClient.prefetchQuery(listQuery(id)));
};

export type NewList = ListSettings & {
  /** The friend a list for someone is for, or '': they run it too */
  forUserId: string;
  admins: Array<string>;
  /**
   * What each admin, you too, sees of what's bought. Left out: nothing on a new list, and
   * what they saw before on a change.
   */
  adminSees: AdminSees;
  viewers: Array<string>;
  /** What you'll hear about a new list; left out, you hear everything you may */
  notify?: Notify;
};

/** Every change to a list answers with the list as it is now */
const useListMutation = <TVars>(
  id: string,
  request: (vars: TVars) => Promise<WishList>,
) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSuccess: (list) => {
      queryClient.setQueryData(wishKeys.list(list.id), list);
      void queryClient.invalidateQueries({ queryKey: wishKeys.home });
    },
    // Someone else's claim may have beaten yours: show the list as it is
    onError: () =>
      void queryClient.invalidateQueries({ queryKey: wishKeys.list(id) }),
  });
};

export const useCreateList = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (list: NewList) =>
      call<WishList>('POST', '/wishlist/lists', list),
    onSuccess: (list) => {
      queryClient.setQueryData(wishKeys.list(list.id), list);
      void queryClient.invalidateQueries({ queryKey: wishKeys.home });
    },
  });
};

export const useChangeList = (id: string) =>
  useListMutation(id, (settings: NewList) =>
    call<WishList>('PUT', `/wishlist/lists/${id}`, settings),
  );

/** A list's own cover picture, as a link an <img> can load */
export const coverSrc = (cover: Cover) => `${Config.API_BASE_URL}${cover.url}`;

/**
 * Saving a list's own cover: a new picture (a data URL, shrunk already), the one it has
 * moved (image ''), or none at all
 */
export const useSaveCover = (id: string) =>
  useListMutation(
    id,
    (cover: { remove: true } | { remove?: false; image: string; y: number }) =>
      cover.remove
        ? call<WishList>('DELETE', `/wishlist/lists/${id}/cover`)
        : call<WishList>('PUT', `/wishlist/lists/${id}/cover`, {
            image: cover.image,
            y: cover.y,
          }),
  );

/** Picking a list's drawn background by name, or '' to leave it to the list's words */
export const useSaveArt = (id: string) =>
  useListMutation(id, (art: string) =>
    call<WishList>('PUT', `/wishlist/lists/${id}/art`, { art }),
  );

export const useDeleteList = (id: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => call<void>('DELETE', `/wishlist/lists/${id}`),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: wishKeys.list(id) });
      void queryClient.invalidateQueries({ queryKey: wishKeys.home });
    },
  });
};

export const useAddItem = (id: string) =>
  useListMutation(id, (item: ItemInput) =>
    call<WishList>('POST', `/wishlist/lists/${id}/items`, item),
  );

export const useEditItem = (id: string) =>
  useListMutation(id, ({ itemId, item }: { itemId: number; item: ItemInput }) =>
    call<WishList>('PUT', `/wishlist/lists/${id}/items/${itemId}`, item),
  );

export const useRemoveItem = (id: string) =>
  useListMutation(id, (itemId: number) =>
    call<WishList>('DELETE', `/wishlist/lists/${id}/items/${itemId}`),
  );

/** An admin taking a friend's idea on as one of the list's own */
export const useAcceptIdea = (id: string) =>
  useListMutation(id, (itemId: number) =>
    call<WishList>('POST', `/wishlist/lists/${id}/items/${itemId}/accept`),
  );

/**
 * The one button on a thing: getting it is buying it (a claim is always bought);
 * taking that back lets go of it
 */
export const useGotIt = (id: string) =>
  useListMutation(id, ({ itemId, got }: { itemId: number; got: boolean }) =>
    call<WishList>(
      got ? 'POST' : 'DELETE',
      `/wishlist/lists/${id}/items/${itemId}/claim`,
    ),
  );

/**
 * "I got some": one kind of a thing, leaving it open for the others. Which one they got
 * ('' for the thing itself) is posted as a gift, under the thing. Taken back like any
 * gift they posted: useRemoveItem.
 */
export const useGetSome = (id: string) =>
  useListMutation(id, ({ itemId, which }: { itemId: number; which: string }) =>
    call<WishList>('POST', `/wishlist/lists/${id}/items/${itemId}/some`, {
      which,
    }),
  );

/** A giver's question about a thing, for its runners to answer */
export const useAskQuestion = (id: string) =>
  useListMutation(
    id,
    ({ itemId, question }: { itemId: number; question: string }) =>
      call<WishList>(
        'POST',
        `/wishlist/lists/${id}/items/${itemId}/questions`,
        {
          question,
        },
      ),
  );

/** A runner's answer to a giver's question (or a new answer to it) */
export const useAnswerQuestion = (id: string) =>
  useListMutation(
    id,
    ({
      itemId,
      questionId,
      answer,
    }: {
      itemId: number;
      questionId: number;
      answer: string;
    }) =>
      call<WishList>(
        'PUT',
        `/wishlist/lists/${id}/items/${itemId}/questions/${questionId}`,
        { answer },
      ),
  );

/** A question taken back by whoever asked it, or cleared away by a runner */
export const useRemoveQuestion = (id: string) =>
  useListMutation(
    id,
    ({ itemId, questionId }: { itemId: number; questionId: number }) =>
      call<WishList>(
        'DELETE',
        `/wishlist/lists/${id}/items/${itemId}/questions/${questionId}`,
      ),
  );

/** What a pasted link is selling. A shop that won't say gives back just the link. */
export const fetchPreview = (url: string) =>
  call<LinkPreview>('GET', `/wishlist/preview?url=${encodeURIComponent(url)}`);

/** A pasted list's worth of things, added together */
export const useAddItems = (id: string) =>
  useListMutation(id, (items: Array<ItemInput>) =>
    call<WishList>('POST', `/wishlist/lists/${id}/items/batch`, { items }),
  );

/** A few pictures of a thing that came without one, best first; maybe none */
export const fetchImages = async (q: string) =>
  (
    await call<{ images: Array<string> }>(
      'GET',
      `/wishlist/images?q=${encodeURIComponent(q)}`,
    )
  ).images;

/** Everything you hear from Wishlist, list by list */
export const useNotificationSettings = () =>
  useQuery({
    queryKey: wishKeys.notifications,
    queryFn: () => call<Notifications>('GET', '/wishlist/notifications'),
  });

/** Pausing all of Wishlist's notifications, on every device, or unpausing them */
export const usePauseNotifications = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (paused: boolean) =>
      call<Notifications>('PUT', '/wishlist/notifications', { paused }),
    onSuccess: (all) => queryClient.setQueryData(wishKeys.notifications, all),
  });
};

/** What you hear about one list: saved as soon as it's picked */
export const useSetNotify = (id: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (notify: Notify) =>
      call<ListNotify>('PUT', `/wishlist/lists/${id}/notify`, notify),
    onSuccess: (notify) => {
      queryClient.setQueryData<WishList>(
        wishKeys.list(id),
        (list) => list && { ...list, notify },
      );
      queryClient.setQueryData<Notifications>(
        wishKeys.notifications,
        (all) =>
          all && {
            ...all,
            lists: all.lists.map((l) => (l.id === id ? { ...l, notify } : l)),
          },
      );
    },
  });
};
