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
  hiddenFrom,
  runningWithYou,
  seenBy,
  sendSees,
  surpriseQuestion,
  surpriseSummary,
  teamQuestion,
  visibilityDone,
  whoDone,
} from './steps';
import { KINDS, occasionDate } from './words';
import { Button, Message, defaultTitle, firstName, names } from './ui';
import { useMoment } from './motion';
import { DeviceNote, NotifyChoices, notifySummary } from './Notify';
import type { Draft } from './steps';
import type { ListNotify } from './types';
import type { FC, ReactNode } from 'react';
import useAuth from '@/auth/hooks/useAuth';
import { cn } from '@/utils';

type Step = {
  id: string;
  /** What the review calls this answer */
  label: string | ((draft: Draft) => string);
  question: (draft: Draft) => { question: ReactNode; sub?: ReactNode };
  body: FC<{
    draft: Draft;
    change: (changes: Partial<Draft>) => void;
    onPicked?: () => void;
  }>;
  /** Whether it's answered enough to go on */
  done?: (draft: Draft) => boolean;
  /** The answer, said back in the review */
  answer: (draft: Draft) => ReactNode;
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
    <DeviceNote />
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
    label: 'for',
    question: () => ({
      question: "who's this list for?",
      sub: 'you can change anything later.',
    }),
    body: WhoStep,
    done: whoDone,
    answer: (d) =>
      d.kind === 'someone'
        ? `${d.forName.trim() || 'someone you shop for'}${hiddenFrom(d) ? ' · hidden from them' : ''}`
        : d.kind === 'us'
          ? `you & ${d.forName.trim()}`
          : KINDS.find((k) => k.kind === d.kind)?.title,
  },
  {
    id: 'details',
    label: 'about',
    question: () => ({
      question: 'tell us about the list',
      sub: 'what it is, and when it ends.',
    }),
    body: DetailsStep,
    done: () => true,
    answer: (d) => (
      <>
        {d.title.trim() || defaultTitle(d.kind, d.forName)}
        <span className="block text-sm italic text-(--w-soft)">
          {d.date ? `ends after ${occasionDate(d.date)}` : 'keeps going'}
        </span>
        {d.description.trim() && (
          <span className="block text-sm text-(--w-soft) line-clamp-2">
            {d.description.trim()}
          </span>
        )}
      </>
    ),
  },
  {
    id: 'team',
    label: 'run by',
    question: teamQuestion,
    body: TeamStep,
    answer: (d) =>
      runningWithYou(d).length === 0
        ? 'just you'
        : `you & ${names(runningWithYou(d))}`,
  },
  {
    id: 'visibility',
    label: 'seen by',
    question: () => ({
      question: 'who can see it?',
    }),
    body: VisibilityStep,
    done: visibilityDone,
    answer: seenBy,
  },
  {
    id: 'surprise',
    label: (d) =>
      d.kind === 'someone'
        ? runningWithYou(d).length === 1
          ? `${firstName(runningWithYou(d)[0])} sees`
          : 'they see'
        : 'you see',
    question: surpriseQuestion,
    body: SurpriseStep,
    asked: asksSurprise,
    answer: (d) => surpriseSummary(d).title,
  },
  {
    id: 'notify',
    label: 'tell you',
    question: () => ({
      question: 'what should we tell you about?',
      sub: 'all of it to start. turn off what you don’t want.',
    }),
    body: NotifyStep,
    answer: (d) => notifySummary(draftNotify(d), 'admin'),
  },
];

/** The steps' progress: a segment each, filled up to where you are */
const Progress: FC<{ steps: Array<Step>; step: number }> = ({
  steps,
  step,
}) => (
  <div className="flex flex-col gap-1.5">
    <p className="text-sm italic text-(--w-soft)">
      {step < steps.length
        ? `step ${step + 1} of ${steps.length}`
        : 'last look'}
    </p>
    <div
      role="progressbar"
      aria-valuemin={1}
      aria-valuemax={steps.length}
      aria-valuenow={Math.min(step + 1, steps.length)}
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

/** The answers so far, each a tap away from changing */
const Review: FC<{
  steps: Array<Step>;
  draft: Draft;
  goTo: (step: number) => void;
}> = ({ steps, draft, goTo }) => (
  <ul className="flex flex-col rounded-3xl bg-(--w-card) divide-y divide-(--w-chip) overflow-hidden">
    {steps.map((step, i) => (
      <li key={step.id}>
        <button
          type="button"
          onClick={() => goTo(i)}
          className="flex items-start gap-3 w-full px-4 py-3.5 text-left cursor-pointer hover:bg-(--w-banner)"
        >
          <span className="w-16 shrink-0 pt-1 text-sm italic text-(--w-soft)">
            {typeof step.label === 'string' ? step.label : step.label(draft)}
          </span>
          <span className="flex-1 min-w-0 text-lg leading-snug break-words">
            {step.answer(draft)}
          </span>
          <span className="pt-1 text-sm text-(--w-soft) underline decoration-dotted">
            change
          </span>
        </button>
      </li>
    ))}
  </ul>
);

/**
 * Making a list: one easy question at a time (who it's for, its name, who runs it, who
 * sees it, how much you see), then a last look before it's made
 */
const NewListPage = () => {
  const navigate = useNavigate();
  const create = useCreateList();
  const myId = useAuth().user?.id ?? '';
  const play = useMoment();
  const makeButton = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [step, setStep] = useState(0);
  // Came from the last look to change one answer: going on goes straight back there
  const [fromReview, setFromReview] = useState(false);
  const top = useRef<HTMLDivElement>(null);

  const change = (changes: Partial<Draft>) =>
    setDraft((d) => ({ ...d, ...changes }));

  useEffect(() => {
    top.current?.scrollIntoView({ block: 'start' });
  }, [step]);

  // A list for someone, run by its maker alone, skips the surprise: they see everything
  const steps = STEPS.filter((s) => !s.asked || s.asked(draft));
  const reviewing = step >= steps.length;
  const current = steps[step] as Step | undefined;
  const canGoOn = !current?.done || current.done(draft);

  const next = () => {
    if (!canGoOn) return;
    if (fromReview) {
      setFromReview(false);
      setStep(steps.length);
    } else {
      setStep((s) => Math.min(s + 1, steps.length));
    }
  };
  const back = () => {
    setFromReview(false);
    setStep((s) => Math.max(Math.min(s, steps.length) - 1, 0));
  };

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

  const { question, sub } = current
    ? current.question(draft)
    : { question: 'look good?', sub: 'tap anything to change it.' };
  const Body = current?.body;
  const continueLabel = fromReview ? 'done' : 'next';

  return (
    <div ref={top} className="flex flex-col gap-6 w-full scroll-mt-4 pb-28">
      <div className="flex items-start gap-3">
        <div className="flex-1">
          <Progress steps={steps} step={step} />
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
        key={step}
        id="wish-new-list"
        onSubmit={(e) => {
          e.preventDefault();
          if (reviewing) make();
          else next();
        }}
        className="flex flex-col gap-6 animate-rise"
      >
        <Question sub={sub}>{question}</Question>
        {Body ? (
          <Body
            draft={draft}
            change={change}
            // Picking a list for yourself is the whole step, so it moves on by itself
            onPicked={() => window.setTimeout(next, 250)}
          />
        ) : (
          <Review
            steps={steps}
            draft={draft}
            goTo={(i) => {
              setFromReview(true);
              setStep(i);
            }}
          />
        )}
        {create.isError && <Message error>{create.error.message}</Message>}
      </form>

      {/* Back and on, fixed to the bottom of the screen in thumb's reach, however long
          the step. Outside the form, whose rise animation would anchor it */}
      <div className="fixed inset-x-0 bottom-0 z-10 px-4 sm:px-6 lg:px-8 pt-6 pb-[max(1rem,env(safe-area-inset-bottom))] bg-linear-to-t from-(--w-page) from-60% to-transparent">
        <div className="flex items-center gap-3 mx-auto max-w-md">
          {step > 0 && !fromReview && (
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
            {reviewing ? (
              create.isPending ? (
                'making it…'
              ) : (
                'make the list'
              )
            ) : (
              <>
                {continueLabel}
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
