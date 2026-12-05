// The walkthrough's questions, one per step. The settings page asks them again, each in
// its own drawer, so each is just its answers and how to change them.
import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faCalendarDay,
  faCheck,
  faInfinity,
} from '@fortawesome/free-solid-svg-icons';
import { useFriends } from './api';
import {
  ADMINS_SEE,
  KINDS,
  KIND_DEFAULTS,
  VISIBILITY,
  capitalize,
  whose,
  youAll,
} from './words';
import {
  Avatar,
  Chip,
  ChoiceCard,
  FieldLabel,
  Loading,
  Message,
  TextField,
  displayName,
  firstName,
  names,
} from './ui';
import type { AdminsSee, ListSettings, Visibility } from './types';
import type { FC, ReactNode } from 'react';
import type { User } from '@/api/Api';
import useAuth from '@/auth/hooks/useAuth';

/** Everything the walkthrough has been told so far */
export type Draft = ListSettings & {
  /** Kept as the list has it; new lists don't pick one */
  occasion: string;
  /** The friend a list for someone is for, if they're on here: they run it too */
  forUser: User | null;
  /** Who else runs it with you */
  admins: Array<User>;
  /** Who can see it, when visibility is 'chosen' */
  viewers: Array<User>;
};

export const emptyDraft = (): Draft => ({
  kind: 'me',
  title: '',
  description: '',
  forName: '',
  date: '',
  visibility: 'friends',
  adminsSee: 'nothing',
  occasion: '',
  forUser: null,
  admins: [],
  viewers: [],
});

/** Everyone running it with you: the friend it's for, then the rest */
export const runningWithYou = (draft: Draft) =>
  draft.kind === 'someone' && draft.forUser
    ? [draft.forUser, ...draft.admins]
    : draft.admins;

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
    onPicked?: () => void;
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
            ...(keepAnswers ? {} : KIND_DEFAULTS[kind]),
            ...(kind === 'someone' ? {} : { forUser: null }),
          });
          onPicked?.();
        }}
      />
    ))}
  </div>
);

// ---- 2. the details ----

/** On a list for someone: the friend on here it's for, or else just their name */
export const ForWhomFields: FC<StepProps & { autoFocus?: boolean }> = ({
  draft,
  change,
  autoFocus = true,
}) => (
  <div className="flex flex-col gap-2.5">
    <FieldLabel hint="they'll run it with you">a friend on here?</FieldLabel>
    {/* A friend on here runs it with you; anyone else is just their name */}
    <FriendPicker
      label="a friend it's for"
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
        });
      }}
    />
    {!draft.forUser && (
      <TextField
        id="wish-for-name"
        label="their name"
        placeholder="their first name"
        autoFocus={autoFocus}
        value={draft.forName}
        maxLength={40}
        onChange={(e) => change({ forName: e.target.value })}
      />
    )}
  </div>
);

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
      placeholder={`${capitalize(whose(draft.kind, draft.forName))} wishlist`}
      autoFocus={autoFocus}
      value={draft.title}
      maxLength={80}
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
  if (draft.adminsSee === 'everything') return null;
  if (draft.kind === 'someone') {
    const kept = runningWithYou(draft);
    if (kept.length === 0) return null;
    // "who got them what" only when the friend it's for is the one finding out
    const them =
      kept.length === 1 && kept[0].id === draft.forUser?.id
        ? 'them'
        : draft.forName.trim() || 'them';
    return `after it, ${names(kept)} can see who got ${them} what.`;
  }
  return `after it, ${youAll(draft.admins.length + 1)} can see who got what.`;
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
    {draft.kind === 'someone' && (
      <ForWhomFields draft={draft} change={change} autoFocus={autoFocus} />
    )}
    <TitleFields
      draft={draft}
      change={change}
      autoFocus={autoFocus && draft.kind !== 'someone'}
    />
    <DateField draft={draft} change={change} />
  </div>
);

/** What a description might say, for the kind of list */
const descriptionHint = (draft: Draft) =>
  draft.kind === 'someone'
    ? `what ${draft.forName.trim() || "they're"}${draft.forName.trim() ? "'s" : ''} into, sizes, the party plans…`
    : draft.kind === 'us'
      ? "what you're setting up, sizes, where to send things…"
      : "what you're into lately, sizes, what you don't need…";

export const detailsDone = (draft: Draft) =>
  draft.title.trim() !== '' &&
  (draft.kind !== 'someone' || draft.forName.trim() !== '');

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
  draft.kind === 'us'
    ? {
        question: "who's the other half of “us”?",
        sub: "they'll run it with you.",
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
    draft.kind === 'someone' &&
    draft.forUser &&
    !fixed.some((f) => f.user.id === draft.forUser?.id)
  )
    fixed.push({ user: draft.forUser, why: "it's for them" });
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
        const { icon, title, description } = VISIBILITY[visibility];
        return (
          <ChoiceCard
            key={visibility}
            icon={icon}
            title={title}
            description={description(runningWithYou(draft).length > 0)}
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
        />
      </div>
    )}
  </div>
);

export const visibilityDone = (draft: Draft) =>
  draft.visibility !== 'chosen' || draft.viewers.length > 0;

// ---- 5. the surprise ----

/**
 * Whether there's a surprise to ask about. A list for someone's maker always sees who's
 * getting what, so the question is only what the friends running it with them see.
 */
export const asksSurprise = (draft: Draft) =>
  draft.kind !== 'someone' || runningWithYou(draft).length > 0;

export const surpriseQuestion = (draft: Draft) =>
  draft.kind === 'someone'
    ? {
        question: `should ${names(runningWithYou(draft))} see what's been bought?`,
        sub: `you'll always see who's getting what for ${draft.forName.trim() || 'them'}.`,
      }
    : {
        question:
          draft.admins.length > 0
            ? "should you two see what's been bought?"
            : "should you see what's been bought?",
        sub: "it's your list, so probably not.",
      };

export const SurpriseStep: FC<StepProps> = ({ draft, change }) => {
  const suggested = KIND_DEFAULTS[draft.kind].adminsSee;
  const you =
    draft.kind === 'someone' ? 'they' : youAll(draft.admins.length + 1);
  return (
    <div
      role="radiogroup"
      aria-label="what you see"
      className="flex flex-col gap-3"
    >
      {(['nothing', 'taken', 'everything'] as Array<AdminsSee>).map((see) => {
        const { icon, title, description } = ADMINS_SEE[see];
        return (
          <ChoiceCard
            key={see}
            icon={icon}
            title={title}
            tag={see === suggested ? 'suggested' : undefined}
            description={description(you)}
            selected={draft.adminsSee === see}
            onSelect={() => change({ adminsSee: see })}
          />
        );
      })}
    </div>
  );
};
