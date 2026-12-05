// What the wishlist API sends (server/internal/apps/wishlist/lists.go)
import type { User } from '@/api/Api';

/** Who a list is for: the maker, someone they shop for (a kid), or the makers together */
export type ListKind = 'me' | 'someone' | 'us';

/** Who can see a list: anyone with the link, the admins' friends, or friends picked */
export type Visibility = 'link' | 'friends' | 'chosen';

/** What the list's admins see of what's been claimed */
export type AdminsSee = 'everything' | 'taken' | 'nothing';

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
  adminsSee: AdminsSee;
  /** What it's for (words.ts OCCASIONS), which picks its colors; '' on older lists */
  occasion: string;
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

export type Item = {
  id: number;
  name: string;
  url: string;
  /** A picture of it, from the link's preview, or '' */
  image: string;
  price: string;
  note: string;
  starred: boolean;
  /** A giver's idea rather than the list's own: who suggested it */
  suggestedBy: User | null;
  /** A gift suggestedBy already got that wasn't on the list */
  extra: boolean;
  canEdit: boolean;
  /** Someone's getting it; null when it's open, or when you aren't to know */
  claim: Claim | null;
};

export type WishList = ListSettings & {
  id: string;
  createdBy: string;
  admins: Array<User>;
  /** The friend a list for someone is for, when they're on here (one of its admins) */
  forUser: User | null;
  /** Who was picked to see it (admins only, when visibility is 'chosen') */
  viewers: Array<User>;
  role: Role;
  canClaim: boolean;
  /**
   * How much of the claims you see: everything as a giver, or as the maker of a list
   * for someone; adminsSee for the rest of its admins
   */
  youSee: AdminsSee;
  /** Its day has passed: givers can't claim or add any more */
  ended: boolean;
  items: Array<Item>;
};

export type ItemInput = {
  name: string;
  url: string;
  image: string;
  price: string;
  note: string;
  starred: boolean;
  /** Adding, as a giver: something you already got that wasn't on the list */
  extra?: boolean;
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
