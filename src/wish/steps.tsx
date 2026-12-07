// The walkthrough's questions, one per step. The settings page asks them again, each in
// its own drawer, so each is just its answers and how to change them.
import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faCalendarDay,
  faCheck,
  faEyeSlash,
  faInfinity,
  faUserGroup,
} from '@fortawesome/free-solid-svg-icons';
import { useFriends } from './api';
import {
  ADMINS_SEE,
  KINDS,
  KIND_DEFAULTS,
  LINK_SHARING,
  VISIBILITY,
  visibilityLook,
  youAll,
} from './words';
import {
  Avatar,
  Chip,
  ChoiceCard,
  FieldLabel,
  Loading,
  Message,
  SwitchCard,
  TextField,
  defaultTitle,
  displayName,
  firstName,
  names,
} from './ui';
import type {
  AdminSees,
  AdminsSee,
  ListKind,
  ListSettings,
  Notify,
  Visibility,
  WishList,
} from './types';
import type { FC, ReactNode } from 'react';
import type { User } from '@/api/Api';
import useAuth from '@/auth/hooks/useAuth';

/** Everything the walkthrough has been told so far */
export type Draft = ListSettings & {
  /** Kept as the list has it; new lists don't pick one */
  occasion: string;
  /**
   * The friend a list for someone is for, or the other half of a list for "us", if
   * they're on here: they run it too
   */
  forUser: User | null;
  /** Who else runs it with you */
  admins: Array<User>;
  /** Who can see it, when visibility is 'chosen' */
  viewers: Array<User>;
  /** What you see of what's bought; a list for someone's maker sees everything anyway */
  youSee: AdminsSee;
  /** What you'll hear about it, on a new list (a made list keeps its own, apart) */
  notify?: Notify;
  /** What each of the others running it sees, by id; anyone missing sees nothing */
  adminSees: AdminSees;
};

export const emptyDraft = (): Draft => ({
  kind: 'me',
  title: '',
  description: '',
  forName: '',
  date: '',
  visibility: 'friends',
  linkShared: true,
  occasion: '',
  hiddenFromThem: false,
  noSuggestions: false,
  forUser: null,
  admins: [],
  viewers: [],
  youSee: 'nothing',
  adminSees: {},
  // Everything you can hear about your own list, to start
  notify: { bought: true, added: true, questions: true },
});

/** A made list's settings as a draft, for changing them */
export const listDraft = (list: WishList, myId: string): Draft => ({
  kind: list.kind,
  title: list.title,
  description: list.description,
  forName: list.forName,
  date: list.date,
  visibility: list.visibility,
  linkShared: list.linkShared,
  occasion: list.occasion,
  hiddenFromThem: list.hiddenFromThem,
  noSuggestions: list.noSuggestions,
  // You're one of them already; the rest run it with you
  forUser: list.forUser,
  admins: list.admins.filter((a) => a.id !== myId && a.id !== list.forUser?.id),
  viewers: list.viewers,
  youSee: list.adminSees[myId] ?? 'nothing',
  adminSees: list.adminSees,
});

/** What the server takes, from a draft */
export const draftChanges = (draft: Draft, myId: string) => ({
  kind: draft.kind,
  title: draft.title,
  description: draft.description,
  forName: draft.forName,
  forUserId: (draft.kind !== 'me' && draft.forUser?.id) || '',
  hiddenFromThem: draft.hiddenFromThem,
  noSuggestions: draft.noSuggestions,
  date: draft.date,
  visibility: draft.visibility,
  linkShared: draft.linkShared,
  adminSees: sendSees(draft, myId),
  occasion: draft.occasion,
  admins: draft.admins.map((u) => u.id),
  viewers: draft.visibility === 'chosen' ? draft.viewers.map((u) => u.id) : [],
});

/** Everyone running it with you: the friend it's for (or the other half), then the rest */
export const runningWithYou = (draft: Draft) =>
  draft.kind !== 'me' && draft.forUser && !hiddenFrom(draft)
    ? [draft.forUser, ...draft.admins]
    : draft.admins;

/** The friend a list for someone is hidden from, if it is */
export const hiddenFrom = (draft: Draft) =>
  draft.kind === 'someone' && draft.hiddenFromThem ? draft.forUser : null;

type StepProps = {
  draft: Draft;
  change: (changes: Partial<Draft>) => void;
};

/** The step's question, big, with a line under it */
export const Question: FC<{ children: ReactNode; sub?: ReactNode }> = ({
  children,
  sub,
}) => (
  <div className="flex flex-col gap-2">
    <h1 className="text-[2.3rem] leading-[1.05] tracking-[-0.01em] text-(--w-deep)">
      {children}
    </h1>
    {sub && <p className="text-lg leading-snug text-(--w-soft)">{sub}</p>}
  </div>
);

// ---- 1. who it's for ----

export const KindStep: FC<
  StepProps & {
    onPicked?: (kind: ListKind) => void;
    /** Leave the later answers be (on a list that's made) */
    keepAnswers?: boolean;
  }
> = ({ draft, change, onPicked, keepAnswers }) => (
  <div
    role="radiogroup"
    aria-label="who it's for"
    className="flex flex-col gap-3"
  >
    {KINDS.map(({ kind, icon, title, description }) => (
      <ChoiceCard
        key={kind}
        icon={icon}
        title={title}
        description={description}
        selected={draft.kind === kind}
        onSelect={() => {
          // Each kind brings its own sensible answers to the later questions
          change({
            kind,
            ...(keepAnswers
              ? {}
              : {
                  visibility: KIND_DEFAULTS[kind].visibility,
                  youSee: KIND_DEFAULTS[kind].adminsSee,
                  adminSees: {},
                }),
            // Who it's for carries between "someone" and "us"; a list for me has no one
            ...(kind === 'me' ? { forUser: null, forName: '' } : {}),
          });
          onPicked?.(kind);
        }}
      />
    ))}
  </div>
);

// ---- 2. the details ----

/**
 * On a list for someone, who it's for; on a list for "us", the other half. Either a friend
 * on here, or else just their name.
 */
export const ForWhomFields: FC<StepProps & { autoFocus?: boolean }> = ({
  draft,
  change,
  autoFocus = true,
}) => (
  <div className="flex flex-col gap-2.5">
    <FieldLabel
      hint={draft.kind === 'us' ? "they'll run it with you" : undefined}
    >
      {draft.kind === 'us' ? 'are they on here?' : 'a friend on here?'}
    </FieldLabel>
    {/* A friend on here runs it with you; anyone else is just their name */}
    <FriendPicker
      label={draft.kind === 'us' ? 'the other half' : "a friend it's for"}
      picked={draft.forUser ? [draft.forUser] : []}
      empty={null}
      onChange={(picked) => {
        const friend =
          picked.filter((p) => p.id !== draft.forUser?.id).at(-1) ?? null;
        change({
          forUser: friend,
          forName: friend ? firstName(friend) : '',
          // They run it as who it's for, not as well
          admins: draft.admins.filter((a) => a.id !== friend?.id),
          // Nobody to hide it from without a friend picked
          ...(friend ? {} : { hiddenFromThem: false }),
        });
      }}
    />
    {draft.kind === 'someone' && draft.forUser && (
      <HideFromThem draft={draft} change={change} />
    )}
    {!draft.forUser && (
      <TextField
        id="wish-for-name"
        label={draft.kind === 'us' ? 'or just their name' : 'their name'}
        placeholder={
          draft.kind === 'us' ? 'your partner, the kids…' : 'their first name'
        }
        autoFocus={autoFocus}
        value={draft.forName}
        maxLength={40}
        onChange={(e) => change({ forName: e.target.value })}
      />
    )}
    {draft.kind === 'someone' && !draft.forUser && (
      <span className="text-sm leading-snug text-(--w-soft)">
        if they&apos;re on here, pick them above: then you can hide the list
        from them.
      </span>
    )}
  </div>
);

/**
 * On a list for a friend on here: whether they run it with you, or never see it at all.
 * Just naming them isn't enough to keep it from them, since they're a friend of yours.
 */
const HideFromThem: FC<StepProps> = ({ draft, change }) => {
  const them = draft.forName.trim() || 'them';
  return (
    <div
      role="radiogroup"
      aria-label={`can ${them} see it?`}
      className="flex flex-col gap-3 pt-2 animate-rise"
    >
      <FieldLabel>{`can ${them} see it?`}</FieldLabel>
      <ChoiceCard
        icon={faUserGroup}
        title={`${them} runs it with you`}
        description={`${them} sees the list and can add to it. you pick what ${them} sees of what's bought.`}
        selected={!draft.hiddenFromThem}
        onSelect={() => change({ hiddenFromThem: false })}
      />
      <ChoiceCard
        icon={faEyeSlash}
        title={`hide it from ${them}`}
        description={`${them} won't see this list at all, not even with the link. it just has ${them}'s name on it.`}
        selected={draft.hiddenFromThem}
        onSelect={() =>
          change({
            hiddenFromThem: true,
            viewers: draft.viewers.filter((v) => v.id !== draft.forUser?.id),
          })
        }
      />
    </div>
  );
};

/** The list's title and what givers should know */
export const TitleFields: FC<StepProps & { autoFocus?: boolean }> = ({
  draft,
  change,
  autoFocus = true,
}) => (
  <>
    <TextField
      id="wish-title"
      label="title"
      hint="optional"
      placeholder={defaultTitle(draft.kind, draft.forName)}
      autoFocus={autoFocus}
      value={draft.title}
      maxLength={50}
      onChange={(e) => change({ title: e.target.value })}
    />
    <label htmlFor="wish-description" className="flex flex-col gap-2">
      <FieldLabel hint="optional">description</FieldLabel>
      <textarea
        id="wish-description"
        rows={3}
        maxLength={600}
        placeholder={descriptionHint(draft)}
        value={draft.description}
        onChange={(e) => change({ description: e.target.value })}
        className="wish-field leading-snug resize-y"
      />
    </label>
  </>
);

/** The day the list ends, if it does */
/**
 * What changes once a list with an end date is over: whoever didn't get to see who's
 * getting what finds out. Null when nobody's kept from it anyway.
 */
export const revealNote = (draft: Draft) => {
  const people = surpriseFor(draft);
  const kept = people.filter((user) => seeOf(draft, user) !== 'everything');
  if (kept.length === 0) return null;
  if (draft.kind === 'someone') {
    // "who got them what" only when the friend it's for is the one finding out
    const them =
      kept.length === 1 && kept[0]?.id === draft.forUser?.id
        ? 'them'
        : draft.forName.trim() || 'them';
    return `after it, ${peopleNames(kept)} can see who got ${them} what.`;
  }
  return `after it, ${kept.length === people.length ? youAll(people.length) : peopleNames(kept)} can see who got what.`;
};

/** Today, YYYY-MM-DD, where you are */
const localToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

/** When the list ends: never, or after a day you pick */
export const DateField: FC<
  StepProps & {
    /** Off where a heading over it already asks */
    labelled?: boolean;
  }
> = ({ draft, change, labelled = true }) => {
  // Picking "after a day" shows the date before there is one
  const [ends, setEnds] = useState(draft.date !== '');
  return (
    <div className="flex flex-col gap-2.5">
      {labelled && <FieldLabel>does it end?</FieldLabel>}
      <div
        role="radiogroup"
        aria-label="does it end"
        className="flex flex-wrap gap-2"
      >
        {[
          { on: false, label: 'never ends', icon: faInfinity },
          { on: true, label: 'after a day', icon: faCalendarDay },
        ].map(({ on, label, icon }) => (
          <Chip
            key={label}
            role="radio"
            aria-checked={ends === on}
            on={ends === on}
            icon={icon}
            onClick={() => {
              setEnds(on);
              if (!on) change({ date: '' });
            }}
          >
            {label}
          </Chip>
        ))}
      </div>
      {ends && (
        <input
          id="wish-date"
          type="date"
          aria-label="the last day"
          value={draft.date}
          // A day that's passed would end it, showing everyone who got what
          min={
            draft.date && draft.date < localToday() ? draft.date : localToday()
          }
          onChange={(e) => change({ date: e.target.value })}
          className="wish-field"
        />
      )}
      <span className="text-sm leading-snug text-(--w-soft)">
        {!ends
          ? 'it stays up until you delete it.'
          : draft.date
            ? `the list ends after this day. ${revealNote(draft) ?? ''}`
            : 'pick its last day.'}
      </span>
    </div>
  );
};

export const DetailsStep: FC<StepProps & { autoFocus?: boolean }> = ({
  draft,
  change,
  autoFocus = true,
}) => (
  <div className="flex flex-col gap-5">
    <TitleFields draft={draft} change={change} autoFocus={autoFocus} />
    <DateField draft={draft} change={change} />
  </div>
);

/** Who it's for and, if it's for someone else too, who they are */
export const WhoStep: FC<StepProps & { onPicked?: () => void }> = ({
  draft,
  change,
  onPicked,
}) => (
  <div className="flex flex-col gap-6">
    <KindStep
      draft={draft}
      change={change}
      // Only "me" says it all: the others ask who next, right here
      onPicked={(kind) => kind === 'me' && onPicked?.()}
    />
    {draft.kind !== 'me' && (
      <div key={draft.kind} className="flex flex-col gap-2.5 animate-rise">
        <p className="text-xl text-(--w-deep)">
          {draft.kind === 'us' ? "who's in it with you?" : 'who is it for?'}
        </p>
        <ForWhomFields draft={draft} change={change} />
      </div>
    )}
  </div>
);

/** Whether a new list knows who it's for: on "us" too, since there's someone to name */
export const whoDone = (draft: Draft) =>
  draft.kind === 'me' || draft.forName.trim() !== '';

/** What a description might say, for the kind of list */
const descriptionHint = (draft: Draft) =>
  draft.kind === 'someone'
    ? `what ${draft.forName.trim() || "they're"}${draft.forName.trim() ? "'s" : ''} into, sizes, the party plans…`
    : draft.kind === 'us'
      ? "what you're setting up, sizes, where to send things…"
      : "what you're into lately, sizes, what you don't need…";

export const detailsDone = (draft: Draft) =>
  draft.kind !== 'someone' || draft.forName.trim() !== '';

// ---- 3. who runs it ----

/** Your friends, to tap in or out */
const FriendPicker: FC<{
  picked: Array<User>;
  onChange: (picked: Array<User>) => void;
  label: string;
  /** What to say with no friends to pick */
  empty?: ReactNode;
  /** Friends not to offer */
  exclude?: Array<string>;
}> = ({
  picked,
  onChange,
  label,
  empty = <Message>no friends yet. add some on the daily doodle.</Message>,
  exclude = [],
}) => {
  const friends = useFriends();
  const [filter, setFilter] = useState('');

  if (friends.isPending) return <Loading />;
  if (friends.isError) return <Message error>{friends.error.message}</Message>;
  const offered = friends.data.filter((f) => !exclude.includes(f.id));
  if (offered.length === 0) return <>{empty}</>;

  const isPicked = (user: User) => picked.some((p) => p.id === user.id);
  const query = filter.trim().toLowerCase();
  const shown = offered.filter(
    (f) =>
      f.username.toLowerCase().includes(query) ||
      (f.fullName ?? '').toLowerCase().includes(query),
  );
  return (
    <div className="flex flex-col gap-2.5">
      {friends.data.length > 8 && (
        <input
          aria-label="find a friend"
          placeholder="find a friend"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="wish-field"
        />
      )}
      <div role="group" aria-label={label} className="flex flex-wrap gap-2">
        {shown.map((friend) => {
          const on = isPicked(friend);
          return (
            <Chip
              key={friend.id}
              role="checkbox"
              aria-checked={on}
              on={on}
              className="py-1 pl-1 pr-3.5"
              onClick={() =>
                onChange(
                  on
                    ? picked.filter((p) => p.id !== friend.id)
                    : [...picked, friend],
                )
              }
            >
              <Avatar user={friend} size="md" />
              {displayName(friend)}
              {on && <FontAwesomeIcon icon={faCheck} className="text-xs" />}
            </Chip>
          );
        })}
      </div>
    </div>
  );
};

export const teamQuestion = (draft: Draft) =>
  draft.kind === 'us' && draft.forUser
    ? {
        question: 'anyone else running it with you?',
        sub: `${firstName(draft.forUser)}'s on it already.`,
      }
    : draft.kind === 'us'
      ? {
          question: 'anyone helping you run it?',
          sub: 'friends on here can add things too.',
        }
      : hiddenFrom(draft)
        ? {
            question: 'anyone running it with you?',
            sub: `not ${draft.forName.trim() || firstName(hiddenFrom(draft)!)}: it's hidden from them.`,
          }
        : draft.kind === 'someone' && draft.forUser
          ? {
              question: 'anyone else running it with you?',
              sub: `${firstName(draft.forUser)}'s on it already, since it's for them.`,
            }
          : draft.kind === 'someone'
            ? {
                question: 'anyone running it with you?',
                sub: `like ${draft.forName.trim() || 'their'}${draft.forName.trim() ? "'s" : ''} other parent.`,
              }
            : {
                question: 'anyone helping you run it?',
                sub: 'they can add things too.',
              };

export const TeamStep: FC<
  StepProps & {
    /** Who made the list, when it's made: they stay on it. New lists are yours. */
    maker?: User;
  }
> = ({ draft, change, maker }) => {
  const me = useAuth().user;
  // Who runs it whatever you pick, and why: you, whoever made it, and the friend it's for
  const fixed: Array<{ user: User; why: string }> = [];
  if (me) fixed.push({ user: me, why: 'you' });
  if (maker && maker.id !== me?.id) fixed.push({ user: maker, why: 'made it' });
  if (
    draft.kind !== 'me' &&
    draft.forUser &&
    !hiddenFrom(draft) &&
    !fixed.some((f) => f.user.id === draft.forUser?.id)
  )
    fixed.push({
      user: draft.forUser,
      why: draft.kind === 'us' ? 'with you' : "it's for them",
    });
  const fixedIds = fixed.map((f) => f.user.id);
  return (
    <div className="flex flex-col gap-3">
      <ul aria-label="runs it no matter what" className="flex flex-wrap gap-2">
        {fixed.map(({ user, why }) => (
          <li
            key={user.id}
            className="flex items-center gap-2 py-1 pl-1 pr-3.5 rounded-full border-[1.5px] border-dashed border-(--w-line) leading-none"
          >
            <Avatar user={user} size="md" />
            {displayName(user)}
            <span className="text-sm italic text-(--w-soft)">{why}</span>
          </li>
        ))}
      </ul>
      {fixed.length > 1 && (
        <span className="text-sm leading-snug text-(--w-soft)">
          the dashed ones always run it, so they can't be taken off.
        </span>
      )}
      <span className="pt-2 italic text-(--w-soft)">and friends you pick:</span>
      <FriendPicker
        label="who runs it with you"
        picked={draft.admins.filter((a) => !fixedIds.includes(a.id))}
        exclude={fixedIds}
        onChange={(admins) =>
          change({
            admins: [
              ...draft.admins.filter((a) => fixedIds.includes(a.id)),
              ...admins,
            ],
          })
        }
      />
    </div>
  );
};

// ---- 4. who can see it ----

export const VisibilityStep: FC<StepProps> = ({ draft, change }) => (
  <div className="flex flex-col gap-3">
    <div
      role="radiogroup"
      aria-label="who can see it"
      className="flex flex-col gap-3"
    >
      {(Object.keys(VISIBILITY) as Array<Visibility>).map((visibility) => {
        const { icon, title } = visibilityLook(visibility, draft.linkShared);
        return (
          <ChoiceCard
            key={visibility}
            icon={icon}
            title={title}
            description={VISIBILITY[visibility].description(
              runningWithYou(draft).length > 0,
              draft.linkShared,
            )}
            selected={draft.visibility === visibility}
            onSelect={() => change({ visibility })}
          />
        );
      })}
    </div>
    {draft.visibility === 'chosen' && (
      <div className="flex flex-col gap-2.5 pt-2 animate-rise">
        <FieldLabel>who gets to see it?</FieldLabel>
        <FriendPicker
          label="who can see it"
          picked={draft.viewers}
          onChange={(viewers) => change({ viewers })}
          exclude={hiddenFrom(draft) ? [draft.forUser?.id ?? ''] : []}
        />
      </div>
    )}
    {/* Not one of the choices above but a switch of its own, set a little apart */}
    <div className="pt-7">
      <SwitchCard
        icon={LINK_SHARING.icon}
        title={LINK_SHARING.title}
        description={LINK_SHARING.description}
        on={draft.linkShared}
        onChange={(linkShared) => change({ linkShared })}
      />
    </div>
  </div>
);

export const visibilityDone = (draft: Draft) =>
  draft.visibility !== 'chosen' || draft.viewers.length > 0;

// ---- 5. the surprise ----

/**
 * Whose view of what's bought is yours to pick, you (null) among them: on a list for
 * someone, the friends you run it with, since you always see who's getting what; on any
 * other list, everyone running it, you first
 */
export const surpriseFor = (draft: Draft): Array<User | null> =>
  draft.kind === 'someone'
    ? runningWithYou(draft)
    : [null, ...runningWithYou(draft)];

/** What one of them sees: you (null), or a friend running it with you */
export const seeOf = (draft: Draft, user: User | null): AdminsSee =>
  user ? (draft.adminSees[user.id] ?? 'nothing') : draft.youSee;

/** The change to a draft that has user see see */
const setSee = (
  draft: Draft,
  user: User | null,
  see: AdminsSee,
): Partial<Draft> =>
  user
    ? { adminSees: { ...draft.adminSees, [user.id]: see } }
    : { youSee: see };

/** "you & Dee", "Dee & Bo": people by first name, you (null) first */
const peopleNames = (people: Array<User | null>) => {
  const others = names(people.filter((user): user is User => user !== null));
  if (!people.includes(null)) return others;
  return others ? `you & ${others}` : 'you';
};

/** What the server takes, from a draft: what you and each friend running it see */
export const sendSees = (draft: Draft, myId: string): AdminSees => ({
  ...draft.adminSees,
  [myId]: draft.youSee,
});

/**
 * Whether there's a surprise to ask about. A list for someone's maker always sees who's
 * getting what, so the question is only what the friends running it with them see.
 */
export const asksSurprise = (draft: Draft) => surpriseFor(draft).length > 0;

export const surpriseQuestion = (draft: Draft) => {
  const people = surpriseFor(draft);
  const each = people.length > 1;
  return draft.kind === 'someone'
    ? {
        question: `should ${names(runningWithYou(draft))} see what's been bought?`,
        sub: `${each ? 'pick for each. ' : ''}you'll always see who's getting what for ${draft.forName.trim() || 'them'}.`,
      }
    : {
        question: each
          ? `should ${youAll(people.length)} see what's been bought?`
          : "should you see what's been bought?",
        sub: `${each ? 'pick for each of you. ' : ''}it's your list, so probably not.`,
      };
};

/**
 * The surprise in a few words, for its card: one answer when everyone it asks about sees
 * the same, or what each sees
 */
export const surpriseSummary = (draft: Draft) => {
  const people = surpriseFor(draft);
  const sees = people.map((user) => seeOf(draft, user));
  if (sees.every((see) => see === sees[0]))
    return ADMINS_SEE[sees[0] ?? 'nothing'];
  return {
    icon: ADMINS_SEE.taken.icon,
    title: people
      .map(
        (user, i) =>
          `${user ? firstName(user) : 'you'}: ${ADMINS_SEE[sees[i]].short}`,
      )
      .join(' · '),
  };
};

const SEES: Array<AdminsSee> = ['nothing', 'taken', 'everything'];

/** What one person sees, or, with several to ask about, what each of them sees */
export const SurpriseStep: FC<StepProps> = ({ draft, change }) => {
  const me = useAuth().user;
  const suggested = KIND_DEFAULTS[draft.kind].adminsSee;
  const people = surpriseFor(draft);
  if (people.length <= 1) {
    const user = people[0] ?? null;
    const you = user ? 'they' : 'you';
    return (
      <div
        role="radiogroup"
        aria-label="what you see"
        className="flex flex-col gap-3"
      >
        {SEES.map((see) => {
          const { icon, title, description } = ADMINS_SEE[see];
          return (
            <ChoiceCard
              key={see}
              icon={icon}
              title={title}
              tag={see === suggested ? 'suggested' : undefined}
              description={description(you)}
              selected={seeOf(draft, user) === see}
              onSelect={() => change(setSee(draft, user, see))}
            />
          );
        })}
      </div>
    );
  }
  return (
    <ul aria-label="what each person sees" className="flex flex-col gap-5">
      {people.map((user) => {
        const face = user ?? me;
        const name = user ? displayName(user) : 'you';
        return (
          <li key={user?.id ?? 'you'} className="flex flex-col gap-2.5">
            <span className="flex items-center gap-2 leading-none">
              {face && <Avatar user={face} size="md" />}
              {name}
            </span>
            <div
              role="radiogroup"
              aria-label={`what ${name} sees`}
              className="flex flex-wrap gap-2"
            >
              {SEES.map((see) => (
                <Chip
                  key={see}
                  role="radio"
                  aria-checked={seeOf(draft, user) === see}
                  on={seeOf(draft, user) === see}
                  icon={ADMINS_SEE[see].icon}
                  onClick={() => change(setSee(draft, user, see))}
                >
                  {ADMINS_SEE[see].short}
                </Chip>
              ))}
            </div>
          </li>
        );
      })}
    </ul>
  );
};
