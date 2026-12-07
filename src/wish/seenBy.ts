/**
 * What a list says about who sees what: the byline's fine print and the note by friends'
 * bought posts. Plain functions of the list, so every combination is tested
 * (__tests__/seenBy.test.ts). This is the app's privacy promise: each line must be true
 * of what the server enforces (server/internal/apps/wishlist/lists.go).
 */
import { firstName, listOwners, names } from './ui';
import { youAll } from './words';
import type { AdminsSee, WishList } from './types';
import type { User } from '@/api/Api';

/** "Ann", "Ann & Dee", "Ann, Bo & Dee", as names() joins people */
const joined = (list: Array<string>) =>
  list.length <= 1
    ? list.join('')
    : `${list.slice(0, -1).join(', ')} & ${list[list.length - 1]}`;

/** The list's fields these read */
export type SeenByList = Pick<
  WishList,
  | 'kind'
  | 'forName'
  | 'forUser'
  | 'admins'
  | 'adminSees'
  | 'createdBy'
  | 'hiddenFromThem'
  | 'visibility'
  | 'linkShared'
  | 'viewers'
  | 'role'
  | 'youSee'
  | 'ended'
>;

/** Who the list's gifts are for, as a giver would say it */
export const recipient = (list: SeenByList) =>
  list.kind === 'someone'
    ? list.forName
    : list.kind === 'us'
      ? names(listOwners(list))
      : list.admins[0]
        ? firstName(list.admins[0])
        : 'them';

/**
 * What one of a list's admins sees of what's bought: their own adminSees, but the maker of
 * a list for someone always sees everything
 */
export const seesOf = (list: SeenByList, admin: User): AdminsSee =>
  list.kind === 'someone' && admin.id === list.createdBy
    ? 'everything'
    : (list.adminSees[admin.id] ?? 'nothing');

/** Who of a list's admins sees what: just what's taken, or nothing at all */
const seeing = (list: SeenByList, see: AdminsSee) =>
  list.admins.filter((a) => seesOf(list, a) === see);

/** Who a list's claims are kept from: whoever running it doesn't see who's getting what */
const keptFrom = (list: SeenByList) =>
  list.admins.filter((a) => seesOf(list, a) !== 'everything');

/** Whether everyone running the list sees who's getting what */
const allSee = (list: SeenByList) => keptFrom(list).length === 0;

/**
 * Who sees what friends post as bought off the list, said plainly: it's kept from whoever
 * running it has the surprise on, and shown to the rest. Givers see this, by the posts.
 */
export const boughtSeenBy = (list: SeenByList) => {
  // A list hidden from who it's for is a surprise for them first, whoever runs it: they
  // aren't one of its admins, so keptFrom never names them. Named as the byline names
  // them ("hidden from …"), so the two lines agree
  const hiddenFrom =
    list.kind === 'someone' && list.hiddenFromThem ? [list.forName] : [];
  // Once it's over everyone running it sees what was got; who it's hidden from still can't
  if (list.ended)
    return hiddenFrom.length > 0
      ? {
          hidden: true,
          text: `${list.forName} can't see these. the list is over, so everyone running it can.`,
        }
      : {
          hidden: false,
          text: 'the list is over, so everyone running it can see these.',
        };
  const kept = [...hiddenFrom, ...keptFrom(list).map(firstName)];
  if (kept.length > 0)
    return {
      hidden: true,
      text: `${joined(kept)} can't see these. it's a surprise.`,
    };
  // Nothing's a surprise: everyone running it sees what's bought, these included
  const who =
    list.kind === 'someone' && list.forUser
      ? list.forName
      : list.kind === 'us'
        ? recipient(list)
        : names(list.admins);
  return {
    hidden: false,
    text: `${who} can see these. this list isn't a surprise.`,
  };
};

/** "Dee won't", "Dee & Bo just see what's taken": what some others running it see */
const othersSee = (people: Array<User>, see: AdminsSee) => {
  const one = people.length === 1;
  return see === 'nothing'
    ? `${names(people)} won't`
    : see === 'taken'
      ? `${names(people)} just ${one ? 'sees' : 'see'} what's taken`
      : `${names(people)} ${one ? 'sees' : 'see'} who's getting what`;
};

/**
 * The fine print, in one small italic line under the byline: for its runners, who
 * sees it, how much you'll see of what's claimed, and what the others running it see where
 * it isn't the same; for a giver, what the list's people won't see. myId is whoever's
 * looking.
 */
export const listFacts = (list: SeenByList, myId: string) => {
  // Kept from who it's for altogether, said first so it's never missed: its runners
  // know, and givers know to keep it quiet
  const hidden =
    list.kind === 'someone' && list.hiddenFromThem
      ? `hidden from ${list.forName}`
      : '';
  const lead = hidden ? `${hidden} · ` : '';
  if (list.role === 'admin') {
    const others = list.admins.filter((a) => a.id !== myId);
    // Friends of everyone running it can open it (lists.go canSee)
    const friends =
      list.visibility === 'chosen'
        ? `just ${names(list.viewers.filter((v) => v.id !== myId))}`
        : others.length > 0
          ? `your friends and ${names(others)}'s`
          : 'your friends';
    const seenBy =
      list.visibility === 'none'
        ? list.linkShared
          ? 'just people with the link can see it'
          : `only ${youAll(list.admins.length)} can see it`
        : list.linkShared
          ? `${friends} and anyone with the link can see it`
          : `${friends} can see it`;
    // Once it's over, everyone sees who got what
    if (list.ended)
      return `${lead}${seenBy} · it's over, so everyone sees who got what`;
    const claims =
      list.youSee === 'nothing'
        ? "you won't see what's taken or who's getting it"
        : list.youSee === 'taken'
          ? "you'll see what's taken, not by whom"
          : "you see who's getting what";
    // Each of the others is set apart: say what those who don't see as you do see
    const theirs = (['nothing', 'taken', 'everything'] as const)
      .filter((see) => see !== list.youSee)
      .map((see) => {
        const them = others.filter((a) => seesOf(list, a) === see);
        return them.length > 0 ? ` · ${othersSee(them, see)}` : '';
      })
      .join('');
    return `${lead}${seenBy} · ${claims}${theirs}`;
  }
  if (list.ended) return hidden;
  return lead + givenFacts(list);
};

/** For a giver, how much the list's people see of what's claimed */
export const givenFacts = (list: SeenByList) => {
  const others = keptFrom(list);
  if (allSee(list)) return `${names(list.admins)} can see who's getting what`;
  const nothing = seeing(list, 'nothing');
  const taken = seeing(list, 'taken');
  if (list.kind === 'someone') {
    const sees = `${names(list.admins.filter((a) => !others.includes(a)))} can see who's getting what`;
    return (
      sees +
      (nothing.length > 0 ? `, not ${names(nothing)}` : '') +
      (taken.length > 0 ? `; ${names(taken)} just what's taken` : '')
    );
  }
  // One answer for everyone running it, said of them all: on a list for us, as its
  // owners are named; on your own, its helpers too
  const everyone = list.kind === 'us' ? recipient(list) : names(list.admins);
  if (nothing.length === list.admins.length)
    return `${everyone} won't see who's getting what`;
  if (taken.length === list.admins.length)
    return `${everyone} can see what's taken, not by whom`;
  const all = seeing(list, 'everything');
  return [
    nothing.length > 0 && `${names(nothing)} won't see who's getting what`,
    taken.length > 0 && `${names(taken)} can see what's taken, not by whom`,
    all.length > 0 && `${names(all)} can see who's getting what`,
  ]
    .filter(Boolean)
    .join('; ');
};

/**
 * Under an empty list, to its runners: who it's open to while there's nothing on it. A
 * list only shows on friends' home pages once something's on it (lists.go Shared), though
 * whoever may open it can, by its link.
 */
export const startNote = (list: SeenByList) =>
  list.visibility === 'none' && !list.linkShared
    ? `only ${youAll(list.admins.length)} can see it.`
    : list.visibility === 'none'
      ? 'only people you send the link to can see it.'
      : list.visibility === 'chosen'
        ? `it won't show up for ${names(list.viewers)} until there's something on it.`
        : "it won't show up for friends until there's something on it.";
