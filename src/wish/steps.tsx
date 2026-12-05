// The walkthrough's questions, one per step. The settings page asks them again, all on
// one page, so each is just its answers and how to change them.
import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faCalendarDay,
  faCheck,
  faInfinity,
  faPen,
  faPlus,
} from '@fortawesome/free-solid-svg-icons';
import { useFriends } from './api';
import { ItemFields } from './ItemFields';
import {
  ADMINS_SEE,
  CUSTOM,
  KINDS,
  KIND_DEFAULTS,
  OCCASIONS,
  VISIBILITY,
  capitalize,
  whose,
  youAll,
} from './words';
import { emptyItem } from './types';
import {
  Avatar,
  Button,
  Chip,
  ChoiceCard,
  FieldLabel,
  Loading,
  Message,
  TextField,
  displayName,
} from './ui';
import type { AdminsSee, ItemInput, ListSettings, Visibility } from './types';
import type { FC, ReactNode } from 'react';
import type { User } from '@/api/Api';

/** Everything the walkthrough has been told so far */
export type Draft = ListSettings & {
  /** The occasion chip picked, which names the list until you name it yourself */
  occasion: string;
  /** You've typed the name yourself, so picking an occasion leaves it be */
  titleEdited: boolean;
  /** It ends after a day (date), rather than running until it's deleted */
  endsOn: boolean;
  /** Who runs it with you */
  admins: Array<User>;
  /** Who can see it, when visibility is 'chosen' */
  viewers: Array<User>;
  items: Array<ItemInput>;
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
  titleEdited: false,
  endsOn: false,
  admins: [],
  viewers: [],
  items: [emptyItem(), emptyItem(), emptyItem()],
});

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

/** The name the occasion gives a list */
const titleFor = (draft: Draft, occasionId: string) => {
  const occasion = OCCASIONS.find((o) => o.id === occasionId);
  return occasion ? occasion.title(whose(draft.kind, draft.forName)) : '';
};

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
          const next = { ...draft, kind };
          change({
            kind,
            ...(keepAnswers ? {} : KIND_DEFAULTS[kind]),
            title: draft.titleEdited
              ? draft.title
              : titleFor(next, draft.occasion),
          });
          onPicked?.();
        }}
      />
    ))}
  </div>
);

// ---- 2. the occasion ----

export const OccasionStep: FC<StepProps & { autoFocus?: boolean }> = ({
  draft,
  change,
  autoFocus = true,
}) => (
  <div className="flex flex-col gap-5">
    {draft.kind === 'someone' && (
      <TextField
        id="wish-for-name"
        label="what's their name?"
        placeholder="their first name"
        autoFocus={autoFocus}
        value={draft.forName}
        maxLength={40}
        onChange={(e) => {
          const forName = e.target.value;
          const next = { ...draft, forName };
          change({
            forName,
            title: draft.titleEdited
              ? draft.title
              : titleFor(next, draft.occasion),
          });
        }}
      />
    )}
    <div className="flex flex-col gap-2.5">
      <FieldLabel>what's the occasion?</FieldLabel>
      <div
        role="radiogroup"
        aria-label="occasion"
        className="flex flex-wrap gap-2"
      >
        {OCCASIONS.map((occasion) => {
          const selected = draft.occasion === occasion.id;
          return (
            <Chip
              key={occasion.id}
              role="radio"
              aria-checked={selected}
              on={selected}
              icon={occasion.icon}
              onClick={() =>
                change({
                  occasion: occasion.id,
                  title: draft.titleEdited
                    ? draft.title
                    : titleFor(draft, occasion.id),
                  date: draft.date || occasion.date?.() || '',
                  endsOn: draft.endsOn || !!occasion.date,
                })
              }
            >
              {occasion.label}
            </Chip>
          );
        })}
        {/* None of those: name it yourself */}
        <Chip
          role="radio"
          aria-checked={draft.occasion === CUSTOM}
          on={draft.occasion === CUSTOM}
          dashed
          icon={faPen}
          onClick={() => {
            change({
              occasion: CUSTOM,
              title: draft.titleEdited ? draft.title : '',
              titleEdited: draft.titleEdited && draft.title !== '',
            });
            // Straight to the name, since that's the whole answer now
            window.setTimeout(
              () => document.getElementById('wish-title')?.focus(),
              0,
            );
          }}
        >
          something else
        </Chip>
      </div>
    </div>
    <TextField
      id="wish-title"
      label={draft.occasion === CUSTOM ? 'name it' : 'call it'}
      placeholder={
        draft.occasion === CUSTOM
          ? `${capitalize(whose(draft.kind, draft.forName))} first apartment`
          : titleFor(draft, 'anything') || 'My wishlist'
      }
      value={draft.title}
      maxLength={80}
      onChange={(e) => change({ title: e.target.value, titleEdited: true })}
    />
    <EndsField draft={draft} change={change} />
    <label htmlFor="wish-description" className="flex flex-col gap-2">
      <FieldLabel hint="optional">anything givers should know?</FieldLabel>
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
  </div>
);

/** What a description might say, for the kind of list */
const descriptionHint = (draft: Draft) =>
  draft.kind === 'someone'
    ? `what ${draft.forName.trim() || "they're"}${draft.forName.trim() ? "'s" : ''} into, sizes, the party plans…`
    : draft.kind === 'us'
      ? "what you're setting up, sizes, where to send things…"
      : "what you're into lately, sizes, what you don't need…";

/** When the list ends: after a day, or never */
const EndsField: FC<StepProps> = ({ draft, change }) => (
  <div className="flex flex-col gap-2.5">
    <FieldLabel>does it end?</FieldLabel>
    <div
      role="radiogroup"
      aria-label="does it end"
      className="flex flex-wrap gap-2"
    >
      {[
        { on: true, label: 'after a day', icon: faCalendarDay },
        { on: false, label: 'keeps going', icon: faInfinity },
      ].map(({ on, label, icon }) => (
        <Chip
          key={label}
          role="radio"
          aria-checked={draft.endsOn === on}
          on={draft.endsOn === on}
          icon={icon}
          onClick={() => change({ endsOn: on })}
        >
          {label}
        </Chip>
      ))}
    </div>
    {draft.endsOn ? (
      <>
        <input
          id="wish-date"
          type="date"
          aria-label="the day of the occasion"
          value={draft.date}
          onChange={(e) => change({ date: e.target.value })}
          className="wish-field"
        />
        <p className="text-sm leading-snug text-(--w-soft)">
          the day of the occasion. the list wraps up after it and leaves
          friends' home pages.
        </p>
      </>
    ) : (
      <p className="text-sm leading-snug text-(--w-soft)">
        it stays up until you delete it: good for an anytime list.
      </p>
    )}
  </div>
);

export const occasionDone = (draft: Draft) =>
  (!draft.endsOn || draft.date !== '') &&
  draft.title.trim() !== '' &&
  (draft.kind !== 'someone' || draft.forName.trim() !== '');

// ---- 3. who runs it ----

/** Your friends, to tap in or out */
const FriendPicker: FC<{
  picked: Array<User>;
  onChange: (picked: Array<User>) => void;
  label: string;
}> = ({ picked, onChange, label }) => {
  const friends = useFriends();
  const [filter, setFilter] = useState('');

  if (friends.isPending) return <Loading />;
  if (friends.isError) return <Message error>{friends.error.message}</Message>;
  if (friends.data.length === 0)
    return (
      <Message>
        no friends here yet. friends you add on the daily doodle show up here.
      </Message>
    );

  const isPicked = (user: User) => picked.some((p) => p.id === user.id);
  const query = filter.trim().toLowerCase();
  const shown = friends.data.filter(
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
        sub: "they'll run the list with you and see just what you see.",
      }
    : draft.kind === 'someone'
      ? {
          question: 'anyone running it with you?',
          sub: `like ${draft.forName.trim() || 'their'}${draft.forName.trim() ? "'s" : ''} other parent. you'll both add things and see the same view.`,
        }
      : {
          question: 'anyone helping you run it?',
          sub: "someone to add things and keep it tidy. they'll see what you see.",
        };

export const TeamStep: FC<StepProps> = ({ draft, change }) => (
  <div className="flex flex-col gap-3">
    <ChoiceCard
      icon={faCheck}
      title="just me"
      selected={draft.admins.length === 0}
      onSelect={() => change({ admins: [] })}
    />
    <span className="pt-1 italic text-(--w-soft)">or pick friends:</span>
    <FriendPicker
      label="who runs it with you"
      picked={draft.admins}
      onChange={(admins) => change({ admins })}
    />
  </div>
);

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
            description={description(draft.admins.length > 0)}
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

export const surpriseQuestion = (draft: Draft) => ({
  question:
    draft.admins.length > 0
      ? "should you two see what's been bought?"
      : "should you see what's been bought?",
  sub:
    draft.kind === 'someone'
      ? `friends tap "I'll get it" so nothing doubles up. you're buying for ${draft.forName.trim() || 'them'}, so you probably want to know.`
      : 'friends tap "I\'ll get it" so nothing doubles up. it\'s your list, so you might rather not know.',
});

export const SurpriseStep: FC<StepProps> = ({ draft, change }) => {
  const suggested = KIND_DEFAULTS[draft.kind].adminsSee;
  const you = youAll(draft.admins.length + 1);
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

// ---- 6. a few things ----

export const ItemsStep: FC<StepProps> = ({ draft, change }) => {
  const setItem = (i: number, item: ItemInput) =>
    change({ items: draft.items.map((it, j) => (j === i ? item : it)) });
  const examples =
    draft.kind === 'someone'
      ? ['a balance bike', 'dinosaur pajamas', 'books at bedtime']
      : ['cozy socks', 'a good cookbook', 'concert tickets'];
  return (
    <div className="flex flex-col gap-3">
      {draft.items.map((item, i) => (
        <ItemFields
          key={i}
          item={item}
          placeholder={examples[i] ? `like ${examples[i]}` : 'what is it?'}
          onChange={(next) => setItem(i, next)}
          onRemove={
            draft.items.length > 1
              ? () => change({ items: draft.items.filter((_, j) => j !== i) })
              : undefined
          }
        />
      ))}
      <Button
        variant="dashed"
        size="sm"
        icon={faPlus}
        className="self-start"
        onClick={() => change({ items: [...draft.items, emptyItem()] })}
      >
        another
      </Button>
    </div>
  );
};

export const filledItems = (draft: Draft) =>
  draft.items.filter((item) => item.name.trim() !== '');
