// How Wishlist talks about a list, which depends on who it's for: "my birthday" or
// "Robin's birthday", "you'll see" or "you two will see".
import {
  faChild,
  faEye,
  faEyeLowVision,
  faGift,
  faLink,
  faLock,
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
    description: "things you'd love.",
  },
  {
    kind: 'someone',
    icon: faChild,
    title: 'someone I shop for',
    description: 'a kid, a parent, a grandparent.',
  },
  {
    kind: 'us',
    icon: faUserGroup,
    title: 'us',
    description: 'a couple or a family.',
  },
];

/**
 * What a new list of each kind starts with, before you change anything: who sees it, and
 * what its admins see of what's bought
 */
export const KIND_DEFAULTS: Record<
  ListKind,
  Pick<ListSettings, 'visibility'> & { adminsSee: AdminsSee }
> = {
  me: { visibility: 'friends', adminsSee: 'nothing' },
  // Its maker always sees everything; this is for the friends they run it with
  someone: { visibility: 'friends', adminsSee: 'nothing' },
  us: { visibility: 'friends', adminsSee: 'nothing' },
};

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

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
    description: (team: boolean, linkShared: boolean) => string;
  }
> = {
  friends: {
    icon: faUsers,
    title: 'all my friends',
    description: (team) =>
      team ? 'your friends, and theirs.' : 'any of your friends.',
  },
  chosen: {
    icon: faUserCheck,
    title: 'just friends I pick',
    description: (_team, linkShared) =>
      linkShared
        ? 'people you pick, and anyone you send the link to.'
        : 'only people you pick.',
  },
  none: {
    icon: faLock,
    title: 'no one',
    description: (team, linkShared) =>
      linkShared
        ? 'only people you send the link to.'
        : team
          ? 'just the people running it, till you share its link.'
          : 'just you, till you share its link.',
  },
};

/**
 * What who can see a list is called and drawn with: no one, once its link is shared, is
 * whoever gets the link
 */
export const visibilityLook = (visibility: Visibility, linkShared: boolean) =>
  visibility === 'none' && linkShared
    ? { icon: faLink, title: 'just link recipients' }
    : VISIBILITY[visibility];

/** Sharing a list's link with anyone, friends or not: a switch beside VISIBILITY */
export const LINK_SHARING = {
  icon: faLink,
  title: 'anyone with the link',
  description:
    "they can open it too, even if they aren't your friends. good for family who aren't on here yet.",
};

export const ADMINS_SEE: Record<
  AdminsSee,
  {
    icon: IconDefinition;
    title: string;
    /** For one of several people, each picked apart */
    short: string;
    description: (you: string) => string;
  }
> = {
  nothing: {
    icon: faGift,
    title: 'keep it a surprise',
    short: 'surprise',
    description: (you) => `${you} won't see what's claimed.`,
  },
  taken: {
    icon: faEyeLowVision,
    title: "just show what's taken",
    short: "what's taken",
    description: (you) => `${you}'ll see what's taken, not by whom.`,
  },
  everything: {
    icon: faEye,
    title: 'show everything',
    short: 'everything',
    description: (you) => `${you}'ll see who's getting what.`,
  },
};

/** "sat, dec 25", or "" with no date */
export const occasionDay = (date: string) =>
  date ? format(parseISO(date), 'EEE, MMM d').toLowerCase() : '';

/** "21 days to go", "tomorrow!", "today!" or "ended"; "" with no date */
export const countdown = (date: string) => {
  if (!date) return '';
  const days = differenceInCalendarDays(parseISO(date), new Date());
  return days === 0
    ? 'today!'
    : days === 1
      ? 'tomorrow!'
      : days > 1
        ? `${days} days to go`
        : 'ended';
};

/** The countdown, short, for a tight spot: "45d", "today", "1d"; "" with no date */
export const countdownShort = (date: string) => {
  if (!date) return '';
  const days = differenceInCalendarDays(parseISO(date), new Date());
  return days === 0 ? 'today' : days > 0 ? `${days}d` : 'ended';
};

/** The countdown for a line of small print: "18 days left", "1 day left", "today"; "" with no date */
export const countdownLeft = (date: string) => {
  if (!date) return '';
  const days = differenceInCalendarDays(parseISO(date), new Date());
  return days === 0
    ? 'today'
    : days > 0
      ? `${days} ${days === 1 ? 'day' : 'days'} left`
      : 'ended';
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
