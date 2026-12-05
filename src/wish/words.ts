// How Wishlist talks about a list, which depends on who it's for: "my birthday" or
// "Robin's birthday", "you'll see" or "you two will see".
import {
  faBabyCarriage,
  faCakeCandles,
  faChild,
  faEye,
  faEyeLowVision,
  faGift,
  faGraduationCap,
  faLink,
  faRing,
  faTree,
  faUser,
  faUserCheck,
  faUserGroup,
  faUsers,
} from '@fortawesome/free-solid-svg-icons';
import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import type { AdminsSee, ListKind, ListSettings, Visibility } from './types';

export const KINDS: Array<{
  kind: ListKind;
  icon: IconDefinition;
  title: string;
  description: string;
}> = [
  {
    kind: 'me',
    icon: faUser,
    title: 'me',
    description:
      "things you'd love. friends sort out who gets what, and you stay surprised.",
  },
  {
    kind: 'someone',
    icon: faChild,
    title: 'someone I shop for',
    description:
      "a kid, a parent, a grandparent. you're in charge and can see who's getting what.",
  },
  {
    kind: 'us',
    icon: faUserGroup,
    title: 'us',
    description:
      'a couple or a family. make it with your other half, and stay surprised together.',
  },
];

/** What a new list of each kind starts with, before you change anything */
export const KIND_DEFAULTS: Record<
  ListKind,
  Pick<ListSettings, 'visibility' | 'adminsSee'>
> = {
  me: { visibility: 'friends', adminsSee: 'nothing' },
  someone: { visibility: 'friends', adminsSee: 'everything' },
  us: { visibility: 'friends', adminsSee: 'nothing' },
};

export type Occasion = {
  id: string;
  label: string;
  icon: IconDefinition;
  /** The list's name, from whose it is ("my", "Robin's", "our") */
  title: (whose: string) => string;
  /** Its usual day, if it has one */
  date?: () => string;
};

/** The next Dec 25 (this year's, until it's passed) */
const nextChristmas = () => {
  const now = new Date();
  const year =
    now.getMonth() === 11 && now.getDate() > 25
      ? now.getFullYear() + 1
      : now.getFullYear();
  return `${year}-12-25`;
};

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The occasion chip for one that isn't in OCCASIONS: you name it yourself */
export const CUSTOM = 'custom';

export const OCCASIONS: Array<Occasion> = [
  {
    id: 'birthday',
    label: 'birthday',
    icon: faCakeCandles,
    title: (whose) => `${capitalize(whose)} birthday`,
  },
  {
    id: 'christmas',
    label: 'christmas',
    icon: faTree,
    title: (whose) => `${capitalize(whose)} Christmas list`,
    date: nextChristmas,
  },
  {
    id: 'wedding',
    label: 'wedding',
    icon: faRing,
    title: (whose) => `${capitalize(whose)} wedding`,
  },
  {
    id: 'baby',
    label: 'baby shower',
    icon: faBabyCarriage,
    title: (whose) => `${capitalize(whose)} baby shower`,
  },
  {
    id: 'graduation',
    label: 'graduation',
    icon: faGraduationCap,
    title: (whose) => `${capitalize(whose)} graduation`,
  },
  {
    id: 'anything',
    label: 'just because',
    icon: faGift,
    title: (whose) => `${capitalize(whose)} wishlist`,
  },
];

/** "my", "Robin's", "our": whose list it is, as its maker says it */
export const whose = (kind: ListKind, forName: string) => {
  if (kind === 'me') return 'my';
  if (kind === 'us') return 'our';
  const name = forName.trim() || 'their';
  if (name === 'their') return name;
  return name.endsWith('s') ? `${name}'` : `${name}'s`;
};

/** Who runs the list, as "you" or "you two" or "you all" */
export const youAll = (adminCount: number) =>
  adminCount <= 1 ? 'you' : adminCount === 2 ? 'you two' : 'you all';

export const VISIBILITY: Record<
  Visibility,
  {
    icon: IconDefinition;
    title: string;
    description: (team: boolean) => string;
  }
> = {
  friends: {
    icon: faUsers,
    title: 'all my friends',
    description: (team) =>
      team
        ? 'any friend of yours, or of anyone running it with you.'
        : 'any of your friends can open it from their home page.',
  },
  chosen: {
    icon: faUserCheck,
    title: 'just friends I pick',
    description: () => 'only the people you choose next.',
  },
  link: {
    icon: faLink,
    title: 'anyone with the link',
    description: () =>
      "handy for family who aren't on here yet: they'll sign up to claim.",
  },
};

export const ADMINS_SEE: Record<
  AdminsSee,
  {
    icon: IconDefinition;
    title: string;
    description: (you: string) => string;
  }
> = {
  nothing: {
    icon: faGift,
    title: 'keep it a surprise',
    description: (you) =>
      `${you} won't see what's been claimed or what friends suggest. givers still see each other, so nothing doubles up.`,
  },
  taken: {
    icon: faEyeLowVision,
    title: "just show what's taken",
    description: (you) =>
      `${you}'ll see that something's claimed, never who claimed it or whether it's bought.`,
  },
  everything: {
    icon: faEye,
    title: 'show everything',
    description: (you) =>
      `${you}'ll see who's getting what, what's bought, and friends' ideas. best when you're shopping for someone.`,
  },
};

/** "sat, dec 25 · in 21 days", or "" with no date */
export const occasionDate = (date: string) => {
  if (!date) return '';
  const day = parseISO(date);
  const days = differenceInCalendarDays(day, new Date());
  const when =
    days === 0
      ? 'today!'
      : days === 1
        ? 'tomorrow'
        : days > 1
          ? `in ${days} days`
          : 'ended';
  return `${format(day, 'EEE, MMM d').toLowerCase()} · ${when}`;
};

/** The occasions with their own colors (styles.css .wish-theme[data-occasion]) */
const TINTED = ['birthday', 'christmas', 'wedding', 'baby', 'graduation'];

/**
 * Which occasion's colors a list wears: the one it was made for, or for lists made before
 * occasions were kept, a guess from its name. Anything else wears the default sand.
 */
export const themeOf = (list: Pick<ListSettings, 'occasion' | 'title'>) => {
  if (TINTED.includes(list.occasion)) return list.occasion;
  if (list.occasion) return '';
  const title = list.title.toLowerCase();
  if (title.includes('birthday') || title.includes('bday')) return 'birthday';
  if (/christmas|xmas|holiday/.test(title)) return 'christmas';
  if (title.includes('wedding') || title.includes('registry')) return 'wedding';
  if (title.includes('baby')) return 'baby';
  if (title.includes('graduat')) return 'graduation';
  return '';
};
