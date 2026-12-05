import { useCallback, useState } from 'react';
import { Link, getRouteApi, useNavigate } from '@tanstack/react-router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowLeft,
  faCalendarDay,
  faInfinity,
  faPen,
  faTrash,
  faUserGroup,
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
  revealNote,
  runningWithYou,
  surpriseQuestion,
  visibilityDone,
} from './steps';
import {
  Avatars,
  Button,
  Drawer,
  Loading,
  Message,
  SectionHead,
  SettingCard,
  listFaces,
  names,
  useConfirm,
} from './ui';
import { ADMINS_SEE, KINDS, VISIBILITY, occasionDate } from './words';
import type { Draft } from './steps';
import type { WishList } from './types';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import type { FC, ReactNode } from 'react';
import useAuth from '@/auth/hooks/useAuth';

const route = getRouteApi('/wish/$id/settings');

const toDraft = (list: WishList, myId: string): Draft => ({
  kind: list.kind,
  title: list.title,
  description: list.description,
  forName: list.forName,
  date: list.date,
  visibility: list.visibility,
  adminsSee: list.adminsSee,
  occasion: list.occasion,
  // You're one of them already; the rest run it with you
  forUser: list.forUser,
  admins: list.admins.filter((a) => a.id !== myId && a.id !== list.forUser?.id),
  viewers: list.viewers,
});

/** What the server takes, from a draft */
const toChanges = (draft: Draft) => ({
  kind: draft.kind,
  title: draft.title,
  description: draft.description,
  forName: draft.forName,
  forUserId: (draft.kind === 'someone' && draft.forUser?.id) || '',
  date: draft.date,
  visibility: draft.visibility,
  adminsSee: draft.adminsSee,
  occasion: draft.occasion,
  admins: draft.admins.map((u) => u.id),
  viewers: draft.visibility === 'chosen' ? draft.viewers.map((u) => u.id) : [],
});

type Setting = 'kind' | 'title' | 'date' | 'team' | 'visibility' | 'surprise';

/**
 * Changing one setting: the walkthrough's question for it, in a drawer. Nothing changes
 * until you save, which saves the list straight away.
 */
const SettingDrawer: FC<{
  list: WishList;
  setting: Setting;
  onClose: () => void;
}> = ({ list, setting, onClose }) => {
  const save = useChangeList(list.id);
  const myId = useAuth().user?.id ?? '';
  const [draft, setDraft] = useState<Draft>(() => toDraft(list, myId));
  const change = (changes: Partial<Draft>) =>
    setDraft((d) => ({ ...d, ...changes }));
  const valid = detailsDone(draft) && visibilityDone(draft);

  const asked: { title: ReactNode; sub?: ReactNode; body: ReactNode } = {
    kind: {
      title: "who's it for?",
      body: (
        <div className="flex flex-col gap-5">
          <KindStep draft={draft} change={change} keepAnswers />
          {draft.kind === 'someone' && (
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
  }[setting];

  return (
    <Drawer
      title={asked.title}
      sub={asked.sub}
      onClose={onClose}
      footer={
        <>
          <Button variant="soft" className="flex-1" onClick={onClose}>
            cancel
          </Button>
          <Button
            className="flex-1"
            disabled={!valid || save.isPending}
            busy={save.isPending}
            onClick={() =>
              save.mutate(toChanges(draft), { onSuccess: onClose })
            }
          >
            {save.isPending ? 'saving…' : 'save'}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && !save.isPending)
            save.mutate(toChanges(draft), { onSuccess: onClose });
        }}
      >
        {asked.body}
        {save.isError && <Message error>{save.error.message}</Message>}
      </form>
    </Drawer>
  );
};

/** A made list's settings: a card for each, each changed in its own drawer */
const Settings: FC<{ list: WishList }> = ({ list }) => {
  const navigate = useNavigate();
  const remove = useDeleteList(list.id);
  const confirm = useConfirm();
  const myId = useAuth().user?.id ?? '';
  const [open, setOpen] = useState<Setting | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const saved = toDraft(list, myId);
  const team = runningWithYou(saved);
  const kind = KINDS.find((k) => k.kind === saved.kind)!;
  const visibility = VISIBILITY[saved.visibility];
  const surprise = ADMINS_SEE[saved.adminsSee];
  const me = list.admins.filter((a) => a.id === myId);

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
        saved.kind !== 'someone'
          ? kind.title
          : list.forUser?.id === myId
            ? 'a wishlist for you'
            : `you're making a wishlist for ${saved.forName}`,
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
  ];

  return (
    <div className="flex flex-col gap-8 w-full pb-10">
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

      <ul className="flex flex-col gap-2.5">
        {cards.map(({ setting, ...card }) => (
          <li key={setting}>
            <SettingCard {...card} onOpen={() => setOpen(setting)} />
          </li>
        ))}
      </ul>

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
                  onSuccess: () => void navigate({ to: '/wish' }),
                }),
            )
          }
        >
          delete this list
        </Button>
        {remove.isError && <Message error>{remove.error.message}</Message>}
      </section>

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
