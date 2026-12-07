import { describe, expect, it } from 'vitest';
import {
  boughtSeenBy,
  givenFacts,
  listFacts,
  seesOf,
  startNote,
} from '../seenBy';
import { emptyDraft, hiddenFrom, teamQuestion } from '../steps';
import { VISIBILITY } from '../words';
import { firstName } from '../ui';
import type { SeenByList } from '../seenBy';
import type { AdminsSee } from '../types';

// The surprise is the app's privacy promise: every line about who sees what has to be
// true of what the server enforces (server/internal/apps/wishlist/privacy_test.go)

const jon = { id: 'jon', username: 'jonny_p', fullName: 'Jon Proctor' };
const jenny = { id: 'jenny', username: 'jen', fullName: 'Jenny Proctor' };
const sam = { id: 'sam', username: 'sam_r', fullName: 'Sam Reed' };
const dee = { id: 'dee', username: 'dee', fullName: 'Dee Lee' };
const bo = { id: 'bo', username: 'bo', fullName: 'Bo Diaz' };
type Person = typeof jon;

const SEES: Array<AdminsSee> = ['nothing', 'taken', 'everything'];

/** Jon's list for Jenny, the way prod has it: hidden from her, run by Jon alone */
const forJenny: SeenByList = {
  kind: 'someone',
  forName: 'Jenny',
  forUser: jenny,
  admins: [jon],
  adminSees: { jon: 'everything' },
  createdBy: 'jon',
  hiddenFromThem: true,
  visibility: 'friends',
  linkShared: false,
  viewers: [],
  role: 'giver',
  youSee: 'everything',
  ended: false,
};

/** The list as viewer gets it from the server: their role, and what they see */
const as = (list: SeenByList, viewer: Person): SeenByList => {
  const admin = list.admins.find((a) => a.id === viewer.id);
  return {
    ...list,
    role: admin ? 'admin' : 'giver',
    youSee: list.ended || !admin ? 'everything' : seesOf(list, admin),
  };
};

/** The same list not hidden: Jenny runs it with Jon, seeing what she was set to */
const withJenny = (sees: AdminsSee): SeenByList => ({
  ...forJenny,
  hiddenFromThem: false,
  admins: [jon, jenny],
  adminSees: { jon: 'everything', jenny: sees },
});

/** Jon's own list, or Jon's and others' */
const own = (
  sees: Record<string, AdminsSee>,
  admins: Array<Person> = [jon],
): SeenByList => ({
  ...forJenny,
  kind: admins.length > 1 ? 'us' : 'me',
  forName: '',
  forUser: null,
  hiddenFromThem: false,
  admins,
  adminSees: sees,
});

describe('boughtSeenBy, the note by friends’ bought posts', () => {
  it('says a hidden list is a surprise for who it’s for, even run by its maker alone', () => {
    expect(boughtSeenBy(forJenny)).toEqual({
      hidden: true,
      text: "Jenny can't see these. it's a surprise.",
    });
  });

  it('names co-runners kept out after who it’s hidden from', () => {
    expect(
      boughtSeenBy({
        ...forJenny,
        admins: [jon, sam, dee],
        adminSees: { jon: 'everything', sam: 'nothing', dee: 'taken' },
      }).text,
    ).toBe("Jenny, Sam & Dee can't see these. it's a surprise.");
  });

  it('says a hidden list for someone not on here is a surprise for them', () => {
    expect(
      boughtSeenBy({ ...forJenny, forUser: null, forName: 'Gran' }).text,
    ).toBe("Gran can't see these. it's a surprise.");
  });

  it('says a list run with who it’s for is a surprise only when they don’t see it all', () => {
    expect(boughtSeenBy(withJenny('nothing')).text).toBe(
      "Jenny can't see these. it's a surprise.",
    );
    expect(boughtSeenBy(withJenny('taken')).hidden).toBe(true);
    expect(boughtSeenBy(withJenny('everything'))).toEqual({
      hidden: false,
      text: "Jenny can see these. this list isn't a surprise.",
    });
  });

  it('names everyone running someone’s own list when none of them are kept out', () => {
    expect(
      boughtSeenBy(own({ jon: 'everything', sam: 'everything' }, [jon, sam]))
        .text,
    ).toBe("Jon & Sam can see these. this list isn't a surprise.");
    expect(
      boughtSeenBy({
        ...own({ jon: 'everything', sam: 'everything' }, [jon, sam]),
        kind: 'me',
      }).text,
    ).toBe("Jon & Sam can see these. this list isn't a surprise.");
  });

  it('says so once the list is over, still keeping it from who it’s hidden from', () => {
    expect(boughtSeenBy({ ...forJenny, ended: true }).text).toBe(
      "Jenny can't see these. the list is over, so everyone running it can.",
    );
    expect(boughtSeenBy({ ...withJenny('nothing'), ended: true })).toEqual({
      hidden: false,
      text: 'the list is over, so everyone running it can see these.',
    });
  });
});

describe('listFacts, the byline’s fine print', () => {
  it('leads with who a hidden list is hidden from, for givers and its runners', () => {
    expect(listFacts(as(forJenny, bo), 'bo')).toBe(
      "hidden from Jenny · Jon can see who's getting what",
    );
    expect(listFacts(as(forJenny, jon), 'jon')).toBe(
      "hidden from Jenny · your friends can see it · you see who's getting what",
    );
  });

  it('keeps the hidden warning for givers once it’s over', () => {
    expect(listFacts(as({ ...forJenny, ended: true }, bo), 'bo')).toBe(
      'hidden from Jenny',
    );
  });

  it('says whose friends can see it: everyone running it’s', () => {
    const list = as(withJenny('nothing'), jon);
    expect(listFacts(list, 'jon')).toMatch(
      /^your friends and Jenny's can see it · /,
    );
    expect(listFacts({ ...list, linkShared: true }, 'jon')).toMatch(
      /^your friends and Jenny's and anyone with the link can see it · /,
    );
  });

  it('tells each runner of a list for us what they see, and what the other sees', () => {
    const us = own({ jon: 'nothing', dee: 'everything' }, [jon, dee]);
    expect(listFacts(as(us, dee), 'dee')).toBe(
      "your friends and Jon's can see it · you see who's getting what · Jon won't",
    );
    expect(listFacts(as(us, jon), 'jon')).toBe(
      "your friends and Dee's can see it · you won't see what's taken or who's getting it · Dee sees who's getting what",
    );
  });

  it('says everyone sees who got what once it’s over, not the old surprise', () => {
    const over = { ...withJenny('nothing'), ended: true };
    expect(listFacts(as(over, jon), 'jon')).toBe(
      "your friends and Jenny's can see it · it's over, so everyone sees who got what",
    );
    expect(listFacts(as(over, jenny), 'jenny')).not.toMatch(/won't/);
  });

  it('names picked viewers but not you', () => {
    const list = {
      ...as(own({ jon: 'nothing' }), jon),
      visibility: 'chosen' as const,
      viewers: [bo, jon],
    };
    expect(listFacts(list, 'jon')).toMatch(/^just Bo can see it · /);
  });
});

/**
 * Every list: each kind, run by one to three people, each set to see each answer, seen
 * by each of them and by a giver, before and after its day
 */
const everyList = function* () {
  const kinds: Array<[string, (admins: Array<Person>) => Partial<SeenByList>]> =
    [
      [
        'own',
        (admins) => ({
          kind: admins.length > 1 ? 'us' : 'me',
          forName: '',
          forUser: null,
          hiddenFromThem: false,
        }),
      ],
      [
        'for a name',
        () => ({
          kind: 'someone',
          forName: 'Gran',
          forUser: null,
          hiddenFromThem: false,
        }),
      ],
      [
        'hidden from Jenny',
        () => ({
          kind: 'someone',
          forName: 'Jenny',
          forUser: jenny,
          hiddenFromThem: true,
        }),
      ],
      [
        'run with Jenny',
        () => ({
          kind: 'someone',
          forName: 'Jenny',
          forUser: jenny,
          hiddenFromThem: false,
        }),
      ],
    ];
  for (const [name, kindOf] of kinds)
    for (const others of [[], [sam], [sam, dee]])
      for (const jonSees of SEES)
        for (const othersSee of SEES)
          for (const ended of [false, true]) {
            const kind = kindOf([jon, ...others]);
            // A list run with Jenny has her among its runners
            const admins =
              name === 'run with Jenny'
                ? [jon, jenny, ...others]
                : [jon, ...others];
            const list: SeenByList = {
              ...forJenny,
              ...kind,
              admins,
              adminSees: Object.fromEntries(
                admins.map((a) => [a.id, a.id === 'jon' ? jonSees : othersSee]),
              ),
              ended,
            };
            yield {
              name: `${name}, ${admins.length} running it, jon ${jonSees}, others ${othersSee}${ended ? ', over' : ''}`,
              list,
            };
          }
};

describe('every list says only what’s true', () => {
  it('never calls a list not a surprise when anyone is kept from what’s bought', () => {
    for (const { name, list } of everyList()) {
      const note = boughtSeenBy(list);
      const hidden = list.kind === 'someone' && list.hiddenFromThem;
      const kept = list.admins.filter((a) => seesOf(list, a) !== 'everything');
      if (hidden) {
        expect(note.hidden, name).toBe(true);
        expect(note.text, name).toMatch(/^Jenny\b.*can't see these/);
      } else if (list.ended) {
        expect(note.hidden, name).toBe(false);
      } else {
        expect(note.hidden, name).toBe(kept.length > 0);
        for (const a of kept) expect(note.text, name).toContain(firstName(a));
        if (kept.length > 0)
          expect(note.text, name).not.toMatch(/isn't a surprise/);
      }
    }
  });

  it('tells each runner what they themselves see, and what each other runner sees if it differs', () => {
    for (const { name, list } of everyList())
      for (const viewer of list.admins) {
        const seen = as(list, viewer);
        const facts = listFacts(seen, viewer.id);
        const label = `${name}, seen by ${viewer.id}`;
        const hidden = list.kind === 'someone' && list.hiddenFromThem;
        expect(facts.startsWith('hidden from Jenny · '), label).toBe(hidden);
        // Never "you two/you all" for what one person sees
        expect(facts, label).not.toMatch(/you (two|all) (see|won't|'ll)/);
        if (list.ended) {
          expect(facts, label).toContain('everyone sees who got what');
          expect(facts, label).not.toMatch(/won't|just sees|just see/);
          continue;
        }
        const mine = {
          nothing: "you won't see what's taken or who's getting it",
          taken: "you'll see what's taken, not by whom",
          everything: "you see who's getting what",
        }[seen.youSee];
        expect(facts, label).toContain(mine);
        for (const other of list.admins.filter((a) => a.id !== viewer.id)) {
          const theirs = seesOf(list, other);
          const said = facts
            .split(' · ')
            .find(
              (part) =>
                part.includes(firstName(other)) && !part.includes('can see it'),
            );
          if (theirs === seen.youSee) expect(said, label).toBeUndefined();
          else
            expect(said, `${label}: ${other.id}`).toMatch(
              {
                nothing: /won't$/,
                taken: /just sees? what's taken$/,
                everything: /sees? who's getting what$/,
              }[theirs],
            );
        }
      }
  });

  it('tells givers what each runner sees', () => {
    for (const { name, list } of everyList()) {
      const facts = listFacts(as(list, bo), 'bo');
      const hidden = list.kind === 'someone' && list.hiddenFromThem;
      if (list.ended) {
        expect(facts, name).toBe(hidden ? 'hidden from Jenny' : '');
        continue;
      }
      expect(facts.startsWith('hidden from Jenny · '), name).toBe(hidden);
      const given = givenFacts(list);
      // Everyone who sees everything is named as seeing who's getting what; the rest aren't
      const everyone = list.admins.filter(
        (a) => seesOf(list, a) === 'everything',
      );
      const sees = given
        .split(/; |, not /)
        .find((p) => p.includes("can see who's getting what"));
      for (const a of list.admins) {
        const all = everyone.includes(a);
        expect(
          Boolean(sees?.includes(firstName(a))) ||
            (!all && given.includes(firstName(a))) ||
            (list.kind === 'us' && given.includes('Jon')),
          `${name}: ${a.id}`,
        ).toBe(true);
        if (!all)
          expect(
            sees?.includes(firstName(a)) ?? false,
            `${name}: ${a.id} kept`,
          ).toBe(false);
      }
    }
  });
});

describe('the rest of what the list says', () => {
  it('says an empty list is open to who it is', () => {
    expect(startNote({ ...forJenny, visibility: 'none' })).toBe(
      'only you can see it.',
    );
    expect(
      startNote({ ...forJenny, visibility: 'none', admins: [jon, sam] }),
    ).toBe('only you two can see it.');
    expect(
      startNote({ ...forJenny, visibility: 'none', linkShared: true }),
    ).toBe('only people you send the link to can see it.');
    expect(
      startNote({ ...forJenny, visibility: 'chosen', viewers: [bo] }),
    ).toBe("it won't show up for Bo until there's something on it.");
    expect(startNote(forJenny)).toBe(
      "it won't show up for friends until there's something on it.",
    );
  });

  it('says picked friends and anyone with the link, when the link is shared', () => {
    expect(VISIBILITY.chosen.description(false, false)).toBe(
      'only people you pick.',
    );
    expect(VISIBILITY.chosen.description(false, true)).toBe(
      'people you pick, and anyone you send the link to.',
    );
  });

  it('doesn’t say who a list is hidden from runs it', () => {
    const draft = {
      ...emptyDraft(),
      kind: 'someone' as const,
      forName: 'Jenny',
      forUser: jenny,
      hiddenFromThem: true,
    };
    expect(hiddenFrom(draft)).toBe(jenny);
    expect(teamQuestion(draft).sub).toBe("not Jenny: it's hidden from them.");
    expect(teamQuestion({ ...draft, hiddenFromThem: false }).sub).toBe(
      "Jenny's on it already, since it's for them.",
    );
  });
});
