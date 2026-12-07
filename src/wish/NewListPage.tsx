import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowLeft,
  faChevronRight,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { useCreateList } from './api';
import {
  DetailsStep,
  Question,
  SurpriseStep,
  TeamStep,
  VisibilityStep,
  WhoStep,
  asksSurprise,
  emptyDraft,
  runningWithYou,
  sendSees,
  surpriseQuestion,
  teamQuestion,
  visibilityDone,
  whoDone,
} from './steps';
import { Button, Message } from './ui';
import { useMoment } from './motion';
import { NotifyChoices } from './Notify';
import type { Draft } from './steps';
import type { ListNotify } from './types';
import type { FC, ReactNode } from 'react';
import useAuth from '@/auth/hooks/useAuth';
import { cn } from '@/utils';

type Step = {
  id: string;
  question: (draft: Draft) => { question: ReactNode; sub?: ReactNode };
  body: FC<{
    draft: Draft;
    change: (changes: Partial<Draft>) => void;
    onPicked?: () => void;
  }>;
  /** Whether it's answered enough to go on */
  done?: (draft: Draft) => boolean;
  /** Whether this draft gets the question at all */
  asked?: (draft: Draft) => boolean;
};

/**
 * What you may hear about a list being made, as the list's settings will work it out: what's
 * bought unless it's a surprise to you (a list for someone's maker sees everything), and
 * what's added only when someone else runs it with you
 */
const draftNotify = (draft: Draft): ListNotify => {
  const can = {
    bought: draft.kind === 'someone' || draft.youSee !== 'nothing',
    added: runningWithYou(draft).length > 0,
    questions: true,
  };
  const on = draft.notify ?? can;
  return {
    can,
    on: {
      bought: on.bought && can.bought,
      added: on.added && can.added,
      questions: on.questions && can.questions,
    },
  };
};

/** The last question: what you'll hear about the list, the same as its settings */
const NotifyStep: FC<{
  draft: Draft;
  change: (changes: Partial<Draft>) => void;
}> = ({ draft, change }) => (
  <div className="flex flex-col gap-4">
    <NotifyChoices
      notify={draftNotify(draft)}
      role="admin"
      youSee={draft.kind === 'someone' ? 'everything' : draft.youSee}
      onChange={(notify) => change({ notify })}
    />
  </div>
);

const STEPS: Array<Step> = [
  {
    id: 'kind',
    question: () => ({
      question: "who's this list for?",
      sub: 'you can change anything later.',
    }),
    body: WhoStep,
    done: whoDone,
  },
  {
    id: 'details',
    question: () => ({
      question: 'tell us about the list',
      sub: 'what it is, and when it ends.',
    }),
    body: DetailsStep,
    done: () => true,
  },
  {
    id: 'team',
    question: teamQuestion,
    body: TeamStep,
  },
  {
    id: 'visibility',
    question: () => ({
      question: 'who can see it?',
    }),
    body: VisibilityStep,
    done: visibilityDone,
  },
  {
    id: 'surprise',
    question: surpriseQuestion,
    body: SurpriseStep,
    asked: asksSurprise,
  },
  {
    id: 'notify',
    question: () => ({
      question: 'what should we tell you about?',
      sub: 'all of it to start. turn off what you don’t want.',
    }),
    body: NotifyStep,
  },
];

/** The steps' progress: a segment each, filled up to where you are */
const Progress: FC<{ steps: Array<Step>; step: number }> = ({
  steps,
  step,
}) => (
  <div className="flex flex-col gap-1.5">
    <p className="text-sm italic text-(--w-soft)">
      step {step + 1} of {steps.length}
    </p>
    <div
      role="progressbar"
      aria-valuemin={1}
      aria-valuemax={steps.length}
      aria-valuenow={step + 1}
      className="flex gap-1.5"
    >
      {/* Each segment fills left to right as you reach it, and empties as you go back */}
      {steps.map((s, i) => (
        <span
          key={s.id}
          className="h-1.5 flex-1 rounded-full overflow-hidden bg-(--w-card)"
        >
          <span
            className={cn(
              'block h-full rounded-full transition-[width,background-color] duration-500 ease-[cubic-bezier(0.3,0.7,0.2,1)]',
              i < step ? 'bg-(--w-ink)' : 'bg-(--w-deep)/50',
            )}
            style={{ width: i <= step ? '100%' : '0%' }}
          />
        </span>
      ))}
    </div>
  </div>
);

/**
 * Making a list: one easy question at a time (who it's for, its name, who runs it, who
 * sees it, how much you see, what you'll hear), and it's made from the last one
 */
const NewListPage = () => {
  const navigate = useNavigate();
  const create = useCreateList();
  const myId = useAuth().user?.id ?? '';
  const play = useMoment();
  const makeButton = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [step, setStep] = useState(0);
  const top = useRef<HTMLDivElement>(null);

  const change = (changes: Partial<Draft>) =>
    setDraft((d) => ({ ...d, ...changes }));

  useEffect(() => {
    top.current?.scrollIntoView({ block: 'start' });
  }, [step]);

  // A list for someone, run by its maker alone, skips the surprise: they see everything
  const steps = STEPS.filter((s) => !s.asked || s.asked(draft));
  const at = Math.min(step, steps.length - 1);
  const last = at === steps.length - 1;
  const current = steps[at];
  const canGoOn = !current.done || current.done(draft);

  const next = () => {
    if (canGoOn) setStep(Math.min(at + 1, steps.length - 1));
  };
  const back = () => setStep(Math.max(at - 1, 0));

  const make = () =>
    create.mutate(
      {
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
        viewers:
          draft.visibility === 'chosen' ? draft.viewers.map((u) => u.id) : [],
        notify: draftNotify(draft).on,
      },
      {
        // Made: the petal color fills the screen from the button with the flower
        // turning into place, and the new list is there underneath as it goes
        onSuccess: (list) => {
          play({ kind: 'made', from: makeButton.current });
          void navigate({
            to: '/wish/$id',
            params: { id: list.id },
            search: { made: true },
            // The walkthrough's done: back from the new list goes to your lists
            replace: true,
          });
        },
      },
    );

  const { question, sub } = current.question(draft);
  const Body = current.body;

  return (
    <div ref={top} className="flex flex-col gap-6 w-full scroll-mt-4 pb-28">
      <div className="flex items-start gap-3">
        <div className="flex-1">
          <Progress steps={steps} step={at} />
        </div>
        <Link
          to="/wish"
          aria-label="stop making this list"
          title="stop"
          className="grid place-items-center size-8 -mt-1 text-(--w-soft) hover:text-(--w-ink)"
        >
          <FontAwesomeIcon icon={faXmark} className="text-xl" />
        </Link>
      </div>

      {/* Keyed by step, so each question rises in fresh */}
      <form
        key={at}
        id="wish-new-list"
        onSubmit={(e) => {
          e.preventDefault();
          if (!canGoOn) return;
          if (last) make();
          else next();
        }}
        className="flex flex-col gap-6 animate-rise"
      >
        <Question sub={sub}>{question}</Question>
        <Body
          draft={draft}
          change={change}
          // Picking a list for yourself is the whole step, so it moves on by itself
          onPicked={() => window.setTimeout(next, 250)}
        />
        {create.isError && <Message error>{create.error.message}</Message>}
      </form>

      {/* Back and on, fixed to the bottom of the screen in thumb's reach, however long
          the step. Outside the form, whose rise animation would anchor it */}
      <div className="fixed inset-x-0 bottom-0 z-10 px-4 sm:px-6 lg:px-8 pt-6 pb-[max(1rem,env(safe-area-inset-bottom))] bg-linear-to-t from-(--w-page) from-60% to-transparent">
        <div className="flex items-center gap-3 mx-auto max-w-md">
          {at > 0 && (
            <Button variant="soft" icon={faArrowLeft} onClick={back}>
              back
            </Button>
          )}
          <Button
            ref={makeButton}
            type="submit"
            form="wish-new-list"
            className="flex-1"
            disabled={!canGoOn || create.isPending}
            busy={create.isPending}
          >
            {last ? (
              create.isPending ? (
                'making it…'
              ) : (
                'make the list'
              )
            ) : (
              <>
                next
                <FontAwesomeIcon icon={faChevronRight} className="text-xs" />
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default NewListPage;
