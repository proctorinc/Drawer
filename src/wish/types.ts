// What the wishlist API sends (server/internal/apps/wishlist/lists.go)
import type { User } from '@/api/Api';

/** Who a list is for: the maker, someone they shop for (a kid), or the makers together */
export type ListKind = 'me' | 'someone' | 'us';

/**
 * Which friends see a list on their home pages: all the admins' friends, just the ones
 * picked, or none of them. Anyone else sees it only when its link is shared (linkShared).
 */
export type Visibility = 'friends' | 'chosen' | 'none';

/** What one of a list's admins sees of what's been claimed */
export type AdminsSee = 'everything' | 'taken' | 'nothing';

/**
 * What each of a list's admins sees, by user id. The maker of a list for someone always
 * sees everything; anyone missing sees nothing.
 */
export type AdminSees = Partial<Record<string, AdminsSee>>;

/** The answers to the walkthrough's questions */
export type ListSettings = {
  kind: ListKind;
  title: string;
  /** More about it, for the givers: sizes, what they're into */
  description: string;
  /** Who it's for, when kind is 'someone' */
  forName: string;
  /** The occasion's day, YYYY-MM-DD: the list ends after it. '' keeps it going */
  date: string;
  visibility: Visibility;
  /** Anyone with the link can open it too, friends or not */
  linkShared: boolean;
  /** What it's for (words.ts OCCASIONS), which picks its colors; '' on older lists */
  occasion: string;
  /**
   * A list for a friend on here, kept from them altogether: they don't run it, and can't
   * open it even with the link
   */
  hiddenFromThem: boolean;
  /**
   * Givers can't suggest things, only get what's on it (or post a gift they already got
   * off it). false, the default, takes suggestions
   */
  noSuggestions: boolean;
};

export type Role = 'admin' | 'giver';

export type ListSummary = ListSettings & {
  id: string;
  admins: Array<User>;
  /** The friend a list for someone is for, when they're on here (one of its admins) */
  forUser: User | null;
  itemCount: number;
  role: Role;
  /** Its day has passed */
  ended: boolean;
};

/** Someone getting a thing, as far as you may know of it */
export type Claim = {
  /** Who: null when the admins only see that it's taken */
  by: User | null;
  mine: boolean;
};

/**
 * What kind of thing an item is, guessed by the server from its name and link
 * (server/internal/apps/wishlist/categories.go), for a drawing when it has no picture
 */
export type Category =
  | 'clothing'
  | 'shoes'
  | 'bags'
  | 'jewelry'
  | 'beauty'
  | 'tech'
  | 'gaming'
  | 'toys'
  | 'books'
  | 'music'
  | 'home'
  | 'kitchen'
  | 'sports'
  | 'crafts'
  | 'tools'
  | 'baby'
  | 'pets'
  | 'food'
  | 'experience'
  | 'giftcard'
  | 'other';

/** A giver's own question about a thing, seen by everyone who sees the thing */
export type AskedQuestion = {
  id: number;
  question: string;
  /** Who asked: null for a list's runner it's a surprise to, as it gives away who's buying */
  askedBy: User | null;
  /** '' until one of its runners answers */
  answer: string;
  /** You asked it: you can take it back */
  mine: boolean;
};

export type Item = {
  id: number;
  name: string;
  url: string;
  /** A picture of it, from the link's preview, or '' */
  image: string;
  /** Its runner would rather show the drawing of its kind: the picture's kept, to swap back */
  drawn: boolean;
  price: string;
  note: string;
  starred: boolean;
  /** How many of it the list wants: 1 unless asked for more */
  quantity: number;
  /**
   * A giver's "I got some": the thing on the list it's some of. Always an extra; null for
   * the rest.
   */
  ofItem: number | null;
  /**
   * Its answers to the questions for its kind (questions.ts): question key to answer,
   * only the answered ones
   */
  details: Partial<Record<string, string>>;
  category: Category;
  /** A giver's idea rather than the list's own: who suggested it */
  suggestedBy: User | null;
  /**
   * A friend's idea its admins took on as the list's own: who suggested it, for the
   * credit. null for the rest, suggestions included.
   */
  ideaFrom: User | null;
  /** A gift suggestedBy already got that wasn't on the list */
  extra: boolean;
  /**
   * On a list for "us", which of its people it's for: one of its admins' ids, or 'named'
   * for the other half named but not on here. '' for no one in particular.
   */
  forWhom: string;
  canEdit: boolean;
  /** Someone's getting it; null when it's open, or when you aren't to know */
  claim: Claim | null;
  /** Givers' questions about it and their answers, in the order asked */
  questions: Array<AskedQuestion>;
};

export type WishList = ListSettings & {
  id: string;
  createdBy: string;
  admins: Array<User>;
  /** What each of its admins sees of what's been bought, before it ends */
  adminSees: AdminSees;
  /** The friend a list for someone is for, when they're on here (one of its admins) */
  forUser: User | null;
  /** Who was picked to see it (admins only, when visibility is 'chosen') */
  viewers: Array<User>;
  role: Role;
  canClaim: boolean;
  /**
   * How much of the claims you see: everything as a giver, or as the maker of a list
   * for someone; your own adminSees as one of its other admins; everything once it ends
   */
  youSee: AdminsSee;
  /** Its day has passed: givers can't claim or add any more */
  ended: boolean;
  items: Array<Item>;
  /** Its own cover picture, in place of its drawn background; null when it has none */
  cover: Cover | null;
  /**
   * The drawn background its runners picked (src/wish/covers/art); '' leaves it to the
   * list's words
   */
  art: string;
  /** What you hear about it */
  notify: ListNotify;
};

/**
 * What you hear about one list (server/internal/apps/wishlist/notify.go Notify):
 * something bought, things its runners add, and questions (a runner hears a giver asked;
 * a giver hears one was answered)
 */
export type Notify = { bought: boolean; added: boolean; questions: boolean };

/** What you hear about a list, and what you could */
export type ListNotify = { on: Notify; can: Notify };

/** Everything you hear from Wishlist: all of it paused, and list by list */
export type Notifications = {
  paused: boolean;
  lists: Array<ListSummary & { notify: ListNotify }>;
};

/** A list's own cover picture (server/internal/apps/wishlist/covers.go Cover) */
export type Cover = {
  /** Where it's served, under the API: /wishlist/covers/<key> */
  url: string;
  /** Which part of the picture shows, top (0) to bottom (100) */
  y: number;
};

export type ItemInput = {
  name: string;
  url: string;
  image: string;
  /** Show the drawing of its kind instead of its picture (Item.drawn); left out is the picture */
  drawn?: boolean;
  price: string;
  note: string;
  starred: boolean;
  /** How many of it: left out is 1 */
  quantity?: number;
  /** Answers to its questions; blank ones are dropped */
  details?: Partial<Record<string, string>>;
  /** Adding, as a giver: something you already got that wasn't on the list */
  extra?: boolean;
  /** On a list for "us", which of its people it's for (Item.forWhom); left out is no one */
  forWhom?: string;
  /**
   * Adding from the sheet: its picture (or none) is settled, from pictures already
   * looked for, so the server doesn't search for one again
   */
  pictureChosen?: boolean;
};

export const emptyItem = (): ItemInput => ({
  name: '',
  url: '',
  image: '',
  price: '',
  note: '',
  starred: false,
});

/** What a product page says about itself, to fill in an item from its link */
export type LinkPreview = {
  /** The link tidied (Amazon's down to /dp/<id>) */
  url: string;
  name: string;
  image: string;
  price: string;
};
