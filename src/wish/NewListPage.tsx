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
  ItemsStep,
  KindStep,
  OccasionStep,
  Question,
  SurpriseStep,
  TeamStep,
  VisibilityStep,
  emptyDraft,
  filledItems,
  occasionDone,
  surpriseQuestion,
  teamQuestion,
  visibilityDone,
} from './steps';
import { ADMINS_SEE, KINDS, VISIBILITY, occasionDate, themeOf } from './words';
import { Button, Message, names } from './ui';
import { useOccasionTheme } from './theme';
import type { Draft } from './steps';
import type { FC, ReactNode } from 'react';
import { cn } from '@/utils';

type Step = {
  id: string;
  /** What the review calls this answer */
  label: string;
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
};

const STEPS: Array<Step> = [
  {
    id: 'kind',
    label: 'for',
    question: () => ({
      question: "who's this list for?",
      sub: 'this sets up the rest with good guesses. you can change anything later.',
    }),
    body: KindStep,
    answer: (d) =>
      d.kind === 'someone'
        ? d.forName.trim() || 'someone you shop for'
        : KINDS.find((k) => k.kind === d.kind)?.title,
  },
  {
    id: 'occasion',
    label: 'called',
    question: (d) => ({
      question:
        d.kind === 'someone' ? 'who is it for, and why?' : "what's it for?",
      sub: 'a birthday, a holiday, or just because.',
    }),
    body: OccasionStep,
    done: occasionDone,
    answer: (d) => (
      <>
        {d.title}
        <span className="block text-sm italic text-(--w-soft)">
          {d.endsOn && d.date
            ? `ends after ${occasionDate(d.date)}`
            : 'keeps going'}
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
      d.admins.length === 0 ? 'just you' : `you & ${names(d.admins)}`,
  },
  {
    id: 'visibility',
    label: 'seen by',
    question: () => ({
      question: 'who can see it?',
      sub: 'people who can see it can claim things and suggest ideas.',
    }),
    body: VisibilityStep,
    done: visibilityDone,
    answer: (d) =>
      d.visibility === 'chosen'
        ? names(d.viewers)
        : VISIBILITY[d.visibility].title,
  },
  {
    id: 'surprise',
    label: 'you see',
    question: surpriseQuestion,
    body: SurpriseStep,
    answer: (d) => ADMINS_SEE[d.adminsSee].title,
  },
  {
    id: 'items',
    label: 'on it',
    question: () => ({
      question: 'add a few things',
      sub: 'just the first few. you can add more any time, or skip this for now.',
    }),
    body: ItemsStep,
    answer: (d) => {
      const items = filledItems(d);
      return items.length === 0
        ? 'nothing yet'
        : items.map((i) => i.name.trim()).join(', ');
    },
  },
];

/** The steps' progress: a segment each, filled up to where you are */
const Progress: FC<{ step: number }> = ({ step }) => (
  <div className="flex flex-col gap-1.5">
    <p className="text-sm italic text-(--w-soft)">
      {step < STEPS.length
        ? `step ${step + 1} of ${STEPS.length}`
        : 'last look'}
    </p>
    <div
      role="progressbar"
      aria-valuemin={1}
      aria-valuemax={STEPS.length}
      aria-valuenow={Math.min(step + 1, STEPS.length)}
      className="flex gap-1.5"
    >
      {STEPS.map((s, i) => (
        <span
          key={s.id}
          className={cn(
            'h-1.5 flex-1 rounded-full transition-colors duration-300',
            i < step
              ? 'bg-(--w-ink)'
              : i === step
                ? 'bg-(--w-deep)/50'
                : 'bg-(--w-card)',
          )}
        />
      ))}
    </div>
  </div>
);

/** The answers so far, each a tap away from changing */
const Review: FC<{ draft: Draft; goTo: (step: number) => void }> = ({
  draft,
  goTo,
}) => (
  <ul className="flex flex-col rounded-3xl bg-(--w-card) divide-y divide-(--w-chip) overflow-hidden">
    {STEPS.map((step, i) => (
      <li key={step.id}>
        <button
          type="button"
          onClick={() => goTo(i)}
          className="flex items-start gap-3 w-full px-4 py-3.5 text-left cursor-pointer hover:bg-(--w-banner)"
        >
          <span className="w-16 shrink-0 pt-1 text-sm italic text-(--w-soft)">
            {step.label}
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
 * Making a list: one easy question at a time (who it's for, the occasion, who runs it, who
 * sees it, how much you see, a few things), then a last look before it's made
 */
const NewListPage = () => {
  const navigate = useNavigate();
  const create = useCreateList();
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  // The page takes on the occasion's colors as soon as it's picked
  useOccasionTheme(themeOf(draft));
  const [step, setStep] = useState(0);
  // Came from the last look to change one answer: going on goes straight back there
  const [fromReview, setFromReview] = useState(false);
  const top = useRef<HTMLDivElement>(null);

  const change = (changes: Partial<Draft>) =>
    setDraft((d) => ({ ...d, ...changes }));

  useEffect(() => {
    top.current?.scrollIntoView({ block: 'start' });
  }, [step]);

  const reviewing = step === STEPS.length;
  const current = STEPS[step] as Step | undefined;
  const canGoOn = !current?.done || current.done(draft);

  const next = () => {
    if (!canGoOn) return;
    if (fromReview) {
      setFromReview(false);
      setStep(STEPS.length);
    } else {
      setStep((s) => Math.min(s + 1, STEPS.length));
    }
  };
  const back = () => {
    setFromReview(false);
    setStep((s) => Math.max(s - 1, 0));
  };

  const make = () =>
    create.mutate(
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
        items: filledItems(draft),
      },
      {
        onSuccess: (list) =>
          void navigate({
            to: '/wish/$id',
            params: { id: list.id },
            search: { made: true },
          }),
      },
    );

  const { question, sub } = current
    ? current.question(draft)
    : { question: 'look good?', sub: 'tap anything to change it.' };
  const Body = current?.body;
  const continueLabel = fromReview
    ? 'done'
    : current?.id === 'items' && filledItems(draft).length === 0
      ? 'skip for now'
      : 'next';

  return (
    <div ref={top} className="flex flex-col gap-6 w-full scroll-mt-4">
      <div className="flex items-start gap-3">
        <div className="flex-1">
          <Progress step={step} />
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
            // Picking who it's for is the whole step, so it moves on by itself
            onPicked={() => window.setTimeout(next, 250)}
          />
        ) : (
          <Review
            draft={draft}
            goTo={(i) => {
              setFromReview(true);
              setStep(i);
            }}
          />
        )}
        {create.isError && <Message error>{create.error.message}</Message>}

        {/* Back and on, stuck to the bottom in thumb's reach */}
        <div className="sticky bottom-0 z-10 flex items-center gap-3 -mx-4 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] bg-linear-to-t from-(--w-page) from-70% to-transparent">
          {step > 0 && !fromReview && (
            <Button variant="soft" icon={faArrowLeft} onClick={back}>
              back
            </Button>
          )}
          <Button
            type="submit"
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
      </form>
    </div>
  );
};

export default NewListPage;
