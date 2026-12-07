import { useCallback, useEffect, useRef, useState } from 'react';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faBell,
  faCalendarDay,
  faImage,
  faInfinity,
  faPalette,
  faPen,
  faTrash,
  faUserGroup,
} from '@fortawesome/free-solid-svg-icons';
import { useChangeList, useDeleteList, useList, useSaveCover } from './api';
import { CUSTOM_COVERS, CoverField, coverDraft } from './Cover';
import { artSrc, autoArtMatch, listArtName } from './covers/art';
import { artName, matchedOn } from './covers/categories';
import { useSheetParam } from './sheetParam';
import {
  NotifyChoices,
  notifySummary,
  useNotifyChange,
} from './Notify';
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
  surpriseFor,
  surpriseQuestion,
  surpriseSummary,
  visibilityDone,
} from './steps';
import {
  Avatars,
  Button,
  Drawer,
  ListFace,
  Loading,
  Message,
  SectionHead,
  SettingCard,
  defaultTitle,
  firstName,
  listFaces,
  listOwners,
  listTitle,
  names,
  useConfirm,
  useWide,
} from './ui';
import { BackgroundPicker } from './BackgroundPage';
import { KINDS, LINK_SHARING, occasionDate, visibilityLook } from './words';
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
  linkShared: draft.linkShared,
  adminSees: sendSees(draft, myId),
  occasion: draft.occasion,
  admins: draft.admins.map((u) => u.id),
  viewers: draft.visibility === 'chosen' ? draft.viewers.map((u) => u.id) : [],
});

type Setting =
  | 'kind'
  | 'title'
  | 'cover'
  | 'date'
  | 'team'
  | 'visibility'
  | 'surprise'
  | 'notify';

/** A tab down the left on a wide screen: a setting, or the background picked in place */
type Tab = Setting | 'background';

/**
 * Changing one setting: the walkthrough's question for it, a draft of the answer, and
 * saving it. Nothing changes until you save, which saves the list straight away.
 */
const useSettingForm = (list: WishList, setting: Setting) => {
  const changeList = useChangeList(list.id);
  // A picture of its own saves apart from the rest of the settings
  const saveCover = useSaveCover(list.id);
  // What you hear about it is yours alone, and saves apart too
  const notifyChange = useNotifyChange(list.id);
  const save =
    setting === 'cover'
      ? saveCover
      : setting === 'notify'
        ? notifyChange.save
        : changeList;
  const [notify, setNotify] = useState(list.notify.on);
  const note = useNote();
  const myId = useAuth().user?.id ?? '';
  const [draft, setDraft] = useState<Draft>(() => toDraft(list, myId));
  const [cover, setCover] = useState(() => coverDraft(list.cover));
  // Saved: a word that it took, and its card flashes
  const saved = {
    onSuccess: () => {
      mark(`setting:${setting}`);
      sound.saved();
      note('saved');
    },
  };
  const saveIt = () => {
    if (setting === 'notify') return void notifyChange.change(notify, saved);
    if (setting !== 'cover')
      return changeList.mutate(toChanges(draft, myId), saved);
    saveCover.mutate(
      cover.src === null
        ? { remove: true }
        : { image: cover.picked ?? '', y: cover.y },
      saved,
    );
  };
  const change = (changes: Partial<Draft>) =>
    setDraft((d) => ({ ...d, ...changes }));
  const reset = () => {
    setDraft(toDraft(list, myId));
    setCover(coverDraft(list.cover));
    setNotify(list.notify.on);
  };
  // Who it's for, and hiding it from them, are its maker's to change (lists.go Change)
  const maker = list.admins.find((a) => a.id === list.createdBy);
  const kindLocked = setting === 'kind' && list.createdBy !== myId;
  // On anyone's own list each runner picks what they see; on a list for someone its
  // maker picks for the rest (and the card isn't offered to anyone else)
  const ownSurprise: Draft =
    draft.kind === 'someone' ? draft : { ...draft, admins: [], forUser: null };
  const othersPickTheirOwn =
    draft.kind !== 'someone' && surpriseFor(draft).length > 1;
  const valid =
    !kindLocked &&
    (setting === 'notify' ||
    (setting === 'cover'
      ? cover.src !== null || list.cover !== null
      : detailsDone(draft) && visibilityDone(draft)));
  const dirty =
    setting === 'notify'
      ? JSON.stringify(notify) !== JSON.stringify(list.notify.on)
      : setting === 'cover'
        ? JSON.stringify(cover) !== JSON.stringify(coverDraft(list.cover))
        : JSON.stringify(toChanges(draft, myId)) !==
          JSON.stringify(toChanges(toDraft(list, myId), myId));

  const asked: { title: ReactNode; sub?: ReactNode; body: ReactNode } = {
    kind: {
      title: "who's it for?",
      body: kindLocked ? (
        <Message>
          {`only ${maker ? firstName(maker) : 'whoever made it'} can change who it's for${hiddenFrom(draft) ? ', or that it’s hidden from ' + draft.forName : ''}.`}
        </Message>
      ) : (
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
    cover: {
      title: 'cover picture',
      sub: 'a picture of your own behind the top of your list, in place of the drawn one. it fades into the page, so the name stays easy to read.',
      body: (
        <CoverField
          title={draft.title.trim() || defaultTitle(draft.kind, draft.forName)}
          draft={cover}
          change={setCover}
        />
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
      ...surpriseQuestion(ownSurprise),
      ...(othersPickTheirOwn && {
        sub: "each of you running it picks your own, so nobody's surprise is spoiled for them.",
      }),
      title: surpriseQuestion(ownSurprise).question,
      body: <SurpriseStep draft={ownSurprise} change={change} />,
    },
    notify: {
      title: 'notifications',
      body: (
        <div className="flex flex-col gap-4">
          <NotifyChoices
            notify={{ on: notify, can: list.notify.can }}
            role="admin"
            youSee={list.youSee}
            onChange={setNotify}
          />
        </div>
      ),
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

/** A setting's drawer in the URL: ?sheet=setting-title */
const SETTING_SHEET = 'setting-';

/** On a phone, one setting changes in a drawer over the page */
const SettingDrawer: FC<{
  list: WishList;
  setting: Setting;
  onClose: () => void;
  /** Taken away from outside (the browser's back button): it slides away unsaved */
  gone?: boolean;
}> = ({ list, setting, onClose, gone }) => {
  const { asked, form, save, saveIt, valid } = useSettingForm(list, setting);
  // Cancelled: it slides away without saving
  const [cancelled, setCancelled] = useState(false);
  return (
    <Drawer
      title={asked.title}
      sub={asked.sub}
      onClose={onClose}
      done={save.isSuccess || cancelled || gone}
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
        {asked.sub && (
          <p className="leading-snug text-(--w-soft)">{asked.sub}</p>
        )}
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

/** One setting as a tab down the left: what it is and what it's set to now */
const SettingTab: FC<{
  setting: Tab;
  icon: IconDefinition;
  faces?: ReturnType<typeof listFaces>;
  thumb?: string | null;
  label: string;
  value: ReactNode;
  selected: boolean;
  onSelect: () => void;
}> = ({ setting, icon, faces, thumb, label, value, selected, onSelect }) => (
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
    {thumb ? (
      <img
        src={thumb}
        alt=""
        className="shrink-0 size-10 rounded-xl object-cover object-[50%_30%]"
      />
    ) : faces && faces.length > 0 ? (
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
  const title = listTitle(list, myId);
  const wide = useWide();
  // On a phone, the setting open in its drawer is ?sheet=setting-<name>: back closes it
  const drawer = useSheetParam((sheet) => sheet.startsWith(SETTING_SHEET));
  // On a wide screen one tab is always picked, its setting beside the tabs
  // A link to one setting (a list's title bell, to notifications) opens on its tab
  const [tab, setTab] = useState<Tab>(() =>
    drawer.shown?.startsWith(SETTING_SHEET)
      ? (drawer.shown.slice(SETTING_SHEET.length) as Tab)
      : 'kind',
  );
  const unsaved = useRef(false);
  const onDirty = useCallback((d: boolean) => {
    unsaved.current = d;
  }, []);
  const pickTab = (setting: Tab) => {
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
  const visibility = visibilityLook(saved.visibility, saved.linkShared);
  const surprise = surpriseSummary(saved);
  const me = list.admins.filter((a) => a.id === myId);
  // Whose a list for "us" is, besides you
  const others = listOwners(list).filter((a) => a.id !== myId);

  // The drawn background it wears. On a phone it has a page of its own to pick from;
  // on a wide screen it's picked right in its tab, like the rest.
  const art = listArtName(list);
  const openBackground = () =>
    void navigate({
      to: '/wish/$id/settings/background',
      params: { id: list.id },
    });

  const cards: Array<{
    setting: Tab;
    icon: IconDefinition;
    /** The people the setting's about, by their faces */
    faces?: ReturnType<typeof listFaces>;
    /** A small picture of it, in place of its icon */
    thumb?: string | null;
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
      value: title,
      detail: saved.description || undefined,
    },
    {
      setting: 'background',
      icon: faPalette,
      thumb: art && artSrc(art),
      label: 'background',
      value: art ? artName(art) : 'none',
      detail:
        list.art && list.art !== autoArtMatch(list)?.art
          ? undefined
          : matchedOn(autoArtMatch(list)?.word ?? null),
    },
    // Picking a picture of its own is hidden for now (CUSTOM_COVERS)
    ...(CUSTOM_COVERS
      ? [
          {
            setting: 'cover' as const,
            icon: faImage,
            label: 'cover picture',
            value: list.cover ? 'a picture of your own' : 'the drawn one',
          },
        ]
      : []),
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
        saved.visibility === 'chosen' ||
        (saved.visibility === 'friends' && team.length > 0) ||
        (saved.linkShared && saved.visibility !== 'none') ? (
          <span className="flex flex-col gap-1">
            {/* Friends of everyone running it can open it (lists.go canSee) */}
            {saved.visibility === 'friends' && team.length > 0 && (
              <span>{`your friends and ${names(team)}'s`}</span>
            )}
            {saved.visibility === 'chosen' && (
              <span className="flex items-center gap-2">
                <Avatars users={saved.viewers} size="xs" />
                {names(saved.viewers)}
              </span>
            )}
            {saved.linkShared && (
              <span className="flex items-center gap-2">
                <FontAwesomeIcon icon={LINK_SHARING.icon} className="text-xs" />
                and anyone with the link
              </span>
            )}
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
      setting: 'notify',
      icon: faBell,
      label: 'notifications',
      value: notifySummary(list.notify, 'admin'),
    },
  ];

  const header = (
    <div className="flex flex-col gap-2">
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
            title: `delete “${title}”?`,
            message: "this can't be undone.",
            confirmLabel: 'delete it',
            cancelLabel: 'keep it',
          }).then(
            (ok) =>
              ok &&
              remove.mutate(undefined, {
                onSuccess: () => {
                  sound.removed();
                  note(`deleted “${title}”`);
                  void navigate({ to: '/wish', replace: true });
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

  // The drawer's setting, if it's one this list has (a link could name any)
  const opened = cards
    .map((c) => c.setting)
    .find(
      (s): s is Setting =>
        s !== 'background' && SETTING_SHEET + s === drawer.shown,
    );

  // A setting that's gone (the surprise, once nothing asks it) falls back to the first
  const picked: Tab = cards.some((c) => c.setting === tab) ? tab : 'kind';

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
          {picked === 'background' ? (
            <section
              role="tabpanel"
              id="wish-setting-panel"
              aria-labelledby="wish-setting-tab-background"
              className="min-w-0"
            >
              <BackgroundPicker list={list} embedded />
            </section>
          ) : (
            <SettingPanel
              key={picked}
              list={list}
              setting={picked}
              onDirty={onDirty}
            />
          )}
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
            <SettingCard
              {...card}
              onOpen={() =>
                setting === 'background'
                  ? openBackground()
                  : drawer.open(SETTING_SHEET + setting)
              }
            />
          </li>
        ))}
      </ul>

      {deleting}

      {opened && (
        <SettingDrawer
          key={opened}
          list={list}
          setting={opened}
          gone={drawer.gone}
          onClose={drawer.closed}
        />
      )}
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
