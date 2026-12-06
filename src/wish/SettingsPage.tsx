import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, getRouteApi, useNavigate } from '@tanstack/react-router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowLeft,
  faCalendarDay,
  faInfinity,
  faLightbulb,
  faPen,
  faTrash,
  faUserGroup,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { useChangeList, useDeleteList, useList } from './api';
import {
  DateField,
  ForWhomFields,
  KindStep,
  SurpriseStep,
  TeamStep,
  TitleFields,
  VisibilityStep,
  asksSurprise,
  detailsDone,
  hiddenFrom,
  revealNote,
  runningWithYou,
  sendSees,
  surpriseQuestion,
  surpriseSummary,
  visibilityDone,
} from './steps';
import {
  Avatars,
  Button,
  ChoiceCard,
  Drawer,
  ListFace,
  Loading,
  Message,
  SectionHead,
  SettingCard,
  listFaces,
  listOwners,
  names,
  useConfirm,
} from './ui';
import { KINDS, VISIBILITY, occasionDate } from './words';
import { isFresh, mark, useNote } from './motion';
import * as sound from './sound';
import type { Draft } from './steps';
import type { WishList } from './types';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import type { FC, ReactNode } from 'react';
import useAuth from '@/auth/hooks/useAuth';
import { cn } from '@/utils';

const route = getRouteApi('/wish/$id/settings');

const toDraft = (list: WishList, myId: string): Draft => ({
  kind: list.kind,
  title: list.title,
  description: list.description,
  forName: list.forName,
  date: list.date,
  visibility: list.visibility,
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
const toChanges = (draft: Draft, myId: string) => ({
  kind: draft.kind,
  title: draft.title,
  description: draft.description,
  forName: draft.forName,
  forUserId: (draft.kind !== 'me' && draft.forUser?.id) || '',
  hiddenFromThem: draft.hiddenFromThem,
  noSuggestions: draft.noSuggestions,
  date: draft.date,
  visibility: draft.visibility,
  adminSees: sendSees(draft, myId),
  occasion: draft.occasion,
  admins: draft.admins.map((u) => u.id),
  viewers: draft.visibility === 'chosen' ? draft.viewers.map((u) => u.id) : [],
});

type Setting =
  | 'kind'
  | 'title'
  | 'date'
  | 'team'
  | 'visibility'
  | 'surprise'
  | 'suggestions';

/** Whether friends can suggest things: on, or off with only the list to pick from */
const SuggestionsStep: FC<{
  draft: Draft;
  change: (changes: Partial<Draft>) => void;
}> = ({ draft, change }) => (
  <div
    role="radiogroup"
    aria-label="can friends suggest things?"
    className="flex flex-col gap-3"
  >
    <ChoiceCard
      icon={faLightbulb}
      title="friends can suggest things"
      description="givers can add their own ideas beside yours."
      selected={!draft.noSuggestions}
      onSelect={() => change({ noSuggestions: false })}
    />
    <ChoiceCard
      icon={faXmark}
      title="just what's on the list"
      description="givers pick from your list. they can still post something they already got, so nobody doubles up. ideas already in stay."
      selected={draft.noSuggestions}
      onSelect={() => change({ noSuggestions: true })}
    />
  </div>
);

/**
 * Changing one setting: the walkthrough's question for it, a draft of the answer, and
 * saving it. Nothing changes until you save, which saves the list straight away.
 */
const useSettingForm = (list: WishList, setting: Setting) => {
  const save = useChangeList(list.id);
  const note = useNote();
  const myId = useAuth().user?.id ?? '';
  const [draft, setDraft] = useState<Draft>(() => toDraft(list, myId));
  // Saved: a word that it took, and its card flashes
  const saveIt = () =>
    save.mutate(toChanges(draft, myId), {
      onSuccess: () => {
        mark(`setting:${setting}`);
        sound.saved();
        note('saved');
      },
    });
  const change = (changes: Partial<Draft>) =>
    setDraft((d) => ({ ...d, ...changes }));
  const reset = () => setDraft(toDraft(list, myId));
  const valid = detailsDone(draft) && visibilityDone(draft);
  const dirty =
    JSON.stringify(toChanges(draft, myId)) !==
    JSON.stringify(toChanges(toDraft(list, myId), myId));

  const asked: { title: ReactNode; sub?: ReactNode; body: ReactNode } = {
    kind: {
      title: "who's it for?",
      body: (
        <div className="flex flex-col gap-5">
          <KindStep draft={draft} change={change} keepAnswers />
          {draft.kind !== 'me' && (
            <ForWhomFields draft={draft} change={change} autoFocus={false} />
          )}
        </div>
      ),
    },
    title: {
      title: 'name & description',
      body: (
        <div className="flex flex-col gap-5">
          <TitleFields draft={draft} change={change} />
        </div>
      ),
    },
    date: {
      title: 'when does it end?',
      body: <DateField draft={draft} change={change} labelled={false} />,
    },
    team: {
      title: 'who runs it?',
      body: (
        <TeamStep
          draft={draft}
          change={change}
          maker={list.admins.find((a) => a.id === list.createdBy)}
        />
      ),
    },
    visibility: {
      title: 'who can see it?',
      body: <VisibilityStep draft={draft} change={change} />,
    },
    surprise: {
      ...surpriseQuestion(draft),
      title: surpriseQuestion(draft).question,
      body: <SurpriseStep draft={draft} change={change} />,
    },
    suggestions: {
      title: 'can friends suggest things?',
      body: <SuggestionsStep draft={draft} change={change} />,
    },
  }[setting];

  const form = (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && !save.isPending) saveIt();
      }}
    >
      {asked.body}
      {save.isError && <Message error>{save.error.message}</Message>}
    </form>
  );

  return { asked, form, save, saveIt, valid, dirty, reset };
};

/** On a phone, one setting changes in a drawer over the page */
const SettingDrawer: FC<{
  list: WishList;
  setting: Setting;
  onClose: () => void;
}> = ({ list, setting, onClose }) => {
  const { asked, form, save, saveIt, valid } = useSettingForm(list, setting);
  // Cancelled: it slides away without saving
  const [cancelled, setCancelled] = useState(false);
  return (
    <Drawer
      title={asked.title}
      sub={asked.sub}
      onClose={onClose}
      done={save.isSuccess || cancelled}
      footer={
        <>
          <Button
            variant="soft"
            className="flex-1"
            onClick={() => setCancelled(true)}
          >
            cancel
          </Button>
          <Button
            className="flex-1"
            disabled={!valid || save.isPending}
            busy={save.isPending}
            onClick={saveIt}
          >
            {save.isPending ? 'saving…' : 'save'}
          </Button>
        </>
      }
    >
      {form}
    </Drawer>
  );
};

/**
 * On a wide screen, the picked setting's question sits right of the tabs. It tells the
 * page whether it has changes, so switching tabs can ask before dropping them.
 */
const SettingPanel: FC<{
  list: WishList;
  setting: Setting;
  onDirty: (dirty: boolean) => void;
}> = ({ list, setting, onDirty }) => {
  const { asked, form, save, saveIt, valid, dirty, reset } = useSettingForm(
    list,
    setting,
  );
  const unsaved = dirty && !save.isPending && !save.isSuccess;
  useEffect(() => onDirty(unsaved), [unsaved, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);
  return (
    <section
      role="tabpanel"
      id="wish-setting-panel"
      aria-labelledby={`wish-setting-tab-${setting}`}
      className="flex flex-col gap-5 min-w-0"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-[1.9rem] leading-[1.1] text-(--w-deep)">
          {asked.title}
        </h2>
        {asked.sub && <p className="leading-snug text-(--w-soft)">{asked.sub}</p>}
      </div>
      {form}
      <div className="flex gap-2 justify-end">
        <Button
          variant="soft"
          disabled={!dirty || save.isPending}
          onClick={() => {
            save.reset();
            reset();
          }}
        >
          undo changes
        </Button>
        <Button
          disabled={!valid || !dirty || save.isPending}
          busy={save.isPending}
          onClick={saveIt}
        >
          {save.isPending ? 'saving…' : 'save'}
        </Button>
      </div>
    </section>
  );
};

/** Wide enough for the tabs and their setting side by side */
const WIDE = '(min-width: 768px)';
const useWide = () => {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => {
    const query = window.matchMedia(WIDE);
    const update = () => setWide(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return wide;
};

/** One setting as a tab down the left: what it is and what it's set to now */
const SettingTab: FC<{
  setting: Setting;
  icon: IconDefinition;
  faces?: ReturnType<typeof listFaces>;
  label: string;
  value: ReactNode;
  selected: boolean;
  onSelect: () => void;
}> = ({ setting, icon, faces, label, value, selected, onSelect }) => (
  <button
    type="button"
    role="tab"
    id={`wish-setting-tab-${setting}`}
    aria-selected={selected}
    aria-controls="wish-setting-panel"
    onClick={onSelect}
    className={cn(
      'wish-press [--press:0.985] flex items-center gap-3 w-full px-3 py-2.5 text-left rounded-2xl cursor-pointer',
      selected
        ? 'bg-(--w-ink) text-(--w-cream)'
        : 'text-(--w-ink) hover:bg-(--w-card)',
    )}
  >
    {faces && faces.length > 0 ? (
      <ListFace users={faces} />
    ) : (
      <span
        className={cn(
          'grid place-items-center shrink-0 size-10 rounded-full text-sm',
          selected
            ? 'bg-(--w-cream)/15 text-(--w-cream)'
            : 'bg-(--w-plate) text-(--w-deep)',
        )}
      >
        <FontAwesomeIcon icon={icon} />
      </span>
    )}
    <span className="flex flex-col flex-1 min-w-0">
      <span
        className={cn(
          'text-sm',
          selected ? 'text-(--w-cream)/75' : 'text-(--w-soft)',
        )}
      >
        {label}
      </span>
      <span className="text-lg leading-tight truncate">{value}</span>
    </span>
  </button>
);

/** A made list's settings: a card for each, each changed in its own drawer */
const Settings: FC<{ list: WishList }> = ({ list }) => {
  const navigate = useNavigate();
  const remove = useDeleteList(list.id);
  const note = useNote();
  const confirm = useConfirm();
  const myId = useAuth().user?.id ?? '';
  const wide = useWide();
  const [open, setOpen] = useState<Setting | null>(null);
  const close = useCallback(() => setOpen(null), []);
  // On a wide screen one tab is always picked, its setting beside the tabs
  const [tab, setTab] = useState<Setting>('kind');
  const unsaved = useRef(false);
  const onDirty = useCallback((d: boolean) => {
    unsaved.current = d;
  }, []);
  const pickTab = (setting: Setting) => {
    if (setting === tab) return;
    if (!unsaved.current) return setTab(setting);
    void confirm({
      title: 'drop your changes?',
      message: "you haven't saved this one yet.",
      confirmLabel: 'drop them',
      cancelLabel: 'keep editing',
    }).then((ok) => ok && setTab(setting));
  };
  const saved = toDraft(list, myId);
  const team = runningWithYou(saved);
  const kind = KINDS.find((k) => k.kind === saved.kind)!;
  const visibility = VISIBILITY[saved.visibility];
  const surprise = surpriseSummary(saved);
  const me = list.admins.filter((a) => a.id === myId);
  // Whose a list for "us" is, besides you
  const others = listOwners(list).filter((a) => a.id !== myId);

  const cards: Array<{
    setting: Setting;
    icon: IconDefinition;
    /** The people the setting's about, by their faces */
    faces?: ReturnType<typeof listFaces>;
    label: string;
    value: ReactNode;
    detail?: ReactNode;
  }> = [
    {
      setting: 'kind',
      icon: kind.icon,
      faces: saved.kind === 'me' ? me : listFaces(list),
      label: "who it's for",
      value:
        saved.kind === 'us' && others.length > 0
          ? `you & ${names(others)}`
          : saved.kind !== 'someone'
            ? kind.title
            : list.forUser?.id === myId
              ? 'a wishlist for you'
              : `you're making a wishlist for ${saved.forName}`,
      detail: hiddenFrom(saved)
        ? `hidden from ${saved.forName}: they can't see it at all`
        : undefined,
    },
    {
      setting: 'title',
      icon: faPen,
      label: 'name & description',
      value: saved.title,
      detail: saved.description || undefined,
    },
    {
      setting: 'date',
      icon: saved.date ? faCalendarDay : faInfinity,
      label: 'end date',
      value: occasionDate(saved.date) || 'never ends',
      // Only a list that ends has an after
      detail: (saved.date && revealNote(saved)) || undefined,
    },
    {
      setting: 'team',
      icon: faUserGroup,
      faces: [...me, ...team],
      label: 'who runs it',
      value: team.length > 0 ? `you & ${names(team)}` : 'just you',
    },
    {
      setting: 'visibility',
      icon: visibility.icon,
      label: 'who can see it',
      value: visibility.title,
      detail:
        saved.visibility === 'chosen' ? (
          <span className="flex items-center gap-2">
            <Avatars users={saved.viewers} size="xs" />
            {names(saved.viewers)}
          </span>
        ) : undefined,
    },
    // On a list for someone, what the friends running it see is its maker's to pick
    ...(asksSurprise(saved) &&
    (saved.kind !== 'someone' || list.createdBy === myId)
      ? [
          {
            setting: 'surprise' as const,
            icon: surprise.icon,
            label: 'the surprise',
            value: surprise.title,
          },
        ]
      : []),
    {
      setting: 'suggestions',
      icon: saved.noSuggestions ? faXmark : faLightbulb,
      label: "friends' ideas",
      value: saved.noSuggestions
        ? "just what's on the list"
        : 'friends can suggest things',
    },
  ];

  const header = (
    <div className="flex flex-col gap-2">
      <Link
        to="/wish/$id"
        params={{ id: list.id }}
        className="flex items-center gap-2 text-sm text-(--w-soft) hover:text-(--w-ink)"
      >
        <FontAwesomeIcon icon={faArrowLeft} className="text-xs" />
        back to the list
      </Link>
      <h1 className="text-[2.4rem] leading-[1.05] text-(--w-deep)">
        list settings
      </h1>
    </div>
  );

  const deleting = (
    <section className="flex flex-col gap-3">
      <SectionHead>done with it?</SectionHead>
      <Button
        variant="soft"
        size="sm"
        icon={faTrash}
        className="self-start"
        disabled={remove.isPending}
        onClick={() =>
          void confirm({
            title: `delete “${list.title}”?`,
            message: "this can't be undone.",
            confirmLabel: 'delete it',
            cancelLabel: 'keep it',
          }).then(
            (ok) =>
              ok &&
              remove.mutate(undefined, {
                onSuccess: () => {
                  sound.removed();
                  note(`deleted “${list.title}”`);
                  void navigate({ to: '/wish' });
                },
              }),
          )
        }
      >
        delete this list
      </Button>
      {remove.isError && <Message error>{remove.error.message}</Message>}
    </section>
  );

  // A setting that's gone (the surprise, once nothing asks it) falls back to the first
  const picked = cards.some((c) => c.setting === tab) ? tab : cards[0].setting;

  if (wide)
    return (
      <div className="wish-page grid grid-cols-[19rem_minmax(0,1fr)] gap-10 w-full pb-10">
        <div className="flex flex-col gap-6">
          {header}
          <div
            role="tablist"
            aria-orientation="vertical"
            aria-label="list settings"
            className="stagger flex flex-col gap-1"
          >
            {cards.map(({ setting, detail: _detail, ...card }) => (
              <div
                key={setting}
                className={cn(
                  'rounded-2xl',
                  isFresh(`setting:${setting}`, 2500) && 'wish-touched',
                )}
              >
                <SettingTab
                  setting={setting}
                  {...card}
                  selected={setting === picked}
                  onSelect={() => pickTab(setting)}
                />
              </div>
            ))}
          </div>
          {deleting}
        </div>
        <div className="pt-1">
          <SettingPanel
            key={picked}
            list={list}
            setting={picked}
            onDirty={onDirty}
          />
        </div>
      </div>
    );

  return (
    <div className="wish-page flex flex-col gap-8 w-full pb-10">
      {header}

      <ul className="stagger flex flex-col gap-2.5">
        {cards.map(({ setting, ...card }) => (
          <li
            key={setting}
            className={cn(
              'rounded-3xl',
              isFresh(`setting:${setting}`, 2500) && 'wish-touched',
            )}
          >
            <SettingCard {...card} onOpen={() => setOpen(setting)} />
          </li>
        ))}
      </ul>

      {deleting}

      {open && <SettingDrawer list={list} setting={open} onClose={close} />}
    </div>
  );
};

const SettingsPage = () => {
  const { id } = route.useParams();
  const list = useList(id);
  if (list.isPending) return <Loading />;
  if (list.isError) return <Message error>{list.error.message}</Message>;
  if (list.data.role !== 'admin')
    return <Message>only the people running this list can change it.</Message>;
  return <Settings list={list.data} />;
};

export default SettingsPage;
