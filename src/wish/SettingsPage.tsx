import { useState } from 'react';
import { Link, getRouteApi, useNavigate } from '@tanstack/react-router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faTrash } from '@fortawesome/free-solid-svg-icons';
import { useChangeList, useDeleteList, useList } from './api';
import {
  KindStep,
  OccasionStep,
  SurpriseStep,
  TeamStep,
  VisibilityStep,
  occasionDone,
  surpriseQuestion,
  teamQuestion,
  visibilityDone,
} from './steps';
import { Button, Loading, Message, SectionHead, useConfirm } from './ui';
import { useOccasionTheme } from './theme';
import { themeOf } from './words';
import type { Draft } from './steps';
import type { WishList } from './types';
import type { FC } from 'react';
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
  // It has a name already: picking an occasion here shouldn't change it
  titleEdited: true,
  endsOn: list.date !== '',
  // You're one of them already; the rest run it with you
  admins: list.admins.filter((a) => a.id !== myId),
  viewers: list.viewers,
  items: [],
});

/** The walkthrough's questions again, all on one page, for a list that's made */
const Settings: FC<{ list: WishList }> = ({ list }) => {
  const navigate = useNavigate();
  const save = useChangeList(list.id);
  const remove = useDeleteList(list.id);
  const confirm = useConfirm();
  const myId = useAuth().user?.id ?? '';
  const [draft, setDraft] = useState<Draft>(() => toDraft(list, myId));
  useOccasionTheme(themeOf(draft));
  const change = (changes: Partial<Draft>) =>
    setDraft((d) => ({ ...d, ...changes }));
  const valid = occasionDone(draft) && visibilityDone(draft);

  const back = () =>
    void navigate({ to: '/wish/$id', params: { id: list.id } });

  const submit = () =>
    save.mutate(
      {
        kind: draft.kind,
        title: draft.title,
        description: draft.description,
        forName: draft.forName,
        date: draft.endsOn ? draft.date : '',
        visibility: draft.visibility,
        adminsSee: draft.adminsSee,
        occasion: draft.occasion,
        admins: draft.admins.map((u) => u.id),
        viewers:
          draft.visibility === 'chosen' ? draft.viewers.map((u) => u.id) : [],
      },
      { onSuccess: back },
    );

  const sections = [
    {
      title: "who it's for",
      body: <KindStep draft={draft} change={change} keepAnswers />,
    },
    {
      title: 'the occasion',
      body: <OccasionStep draft={draft} change={change} autoFocus={false} />,
    },
    {
      title: teamQuestion(draft).question,
      body: <TeamStep draft={draft} change={change} />,
    },
    {
      title: 'who can see it?',
      body: <VisibilityStep draft={draft} change={change} />,
    },
    {
      title: surpriseQuestion(draft).question,
      body: <SurpriseStep draft={draft} change={change} />,
    },
  ];

  return (
    <form
      className="flex flex-col gap-8 w-full pb-10"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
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

      {sections.map((section, i) => (
        <section key={i} className="flex flex-col gap-3">
          <SectionHead>{section.title}</SectionHead>
          {section.body}
        </section>
      ))}

      {save.isError && <Message error>{save.error.message}</Message>}
      <div className="sticky bottom-0 z-10 -mx-4 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] bg-linear-to-t from-(--w-page) from-70% to-transparent">
        <Button
          type="submit"
          className="w-full"
          disabled={!valid || save.isPending}
          busy={save.isPending}
        >
          {save.isPending ? 'saving…' : 'save'}
        </Button>
      </div>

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
              message:
                "everything on it goes too, and friends won't see what they claimed. this can't be undone.",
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
    </form>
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
