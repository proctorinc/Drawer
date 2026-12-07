// Going through every open question on a list in one sitting, one at a time like the
// walkthrough that makes a list: a bar of how many there are, the question asked like a
// message, then an answer (a tap or a few words) or a skip, and on to the next. Back goes
// back to any of them to change what was said. Givers' own questions come first; a skip
// leaves one of those for later. The app's questions (a sweater's size) are settled either
// way (a skip is saved as a blank answer, which givers never see). Each answer saves as
// it's given, so closing halfway keeps what's done.
//
// In production only givers' questions are asked here: the app's ones piled up the count
// until runners took real questions for made-up ones. They're still in a thing's sheet.
import { useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faCheck,
  faChevronLeft,
  faChevronRight,
} from '@fortawesome/free-solid-svg-icons';
import { useAnswerQuestion, useEditItem } from './api';
import { CategoryArt } from './CategoryArt';
import { openQuestions, promptOf } from './questions';
import {
  Avatar,
  Button,
  Chip,
  Drawer,
  FadeImg,
  Message,
  firstName,
} from './ui';
import type { Question } from './questions';
import type { AskedQuestion, Item, ItemInput, WishList } from './types';
import type { CSSProperties, FC } from 'react';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { cn } from '@/utils';
import { Config } from '@/config/Config';

const MAX_ANSWER = 60;
/** A giver's question can take a longer answer (server: maxAnswerLen) */
const MAX_ASKED_ANSWER = 300;

/** One thing to answer: a giver's own question, or one of the app's about its kind */
type Step =
  | { kind: 'asked'; item: Item; asked: AskedQuestion }
  | { kind: 'detail'; item: Item; question: Question };

/** What was said back to a question: an answer, or null for a skip */
type Reply = string | null;

/** Givers' questions about a thing still waiting on an answer */
export const unanswered = (item: Item) =>
  item.questions.filter((q) => !q.answer);

/** Whether the app's own questions (a sweater's size) are asked alongside givers' */
export const APP_QUESTIONS = Config.ENV !== 'production';

/** Whether a thing's app questions are still worth asking: the list's own, still to get */
const detailAskable = (i: Item, app: boolean) =>
  app && !i.suggestedBy && !i.extra && !i.claim;

/** The things on a list whose runner can still be asked something, and how many */
export const askable = (list: WishList, app = APP_QUESTIONS) =>
  list.role === 'admin'
    ? list.items.filter(
        (i) => i.canEdit && (unanswered(i).length > 0 || detailAskable(i, app)),
      )
    : [];

const stepsOf = (items: Array<Item>, app = APP_QUESTIONS): Array<Step> => [
  // What givers actually asked comes first
  ...items.flatMap((item) =>
    unanswered(item).map((asked) => ({ kind: 'asked' as const, item, asked })),
  ),
  ...items
    .filter((i) => detailAskable(i, app))
    .flatMap((item) =>
      openQuestions(item).map((question) => ({
        kind: 'detail' as const,
        item,
        question,
      })),
    ),
];

export const openCount = (items: Array<Item>, app = APP_QUESTIONS) =>
  stepsOf(items, app).length;

/** How many of those are givers' own questions */
export const askedCount = (items: Array<Item>) =>
  items.reduce((n, item) => n + unanswered(item).length, 0);

/** A step as it's asked */
const promptFor = (step: Step) =>
  step.kind === 'asked' ? step.asked.question : promptOf(step.question);

const Thumb: FC<{ item: Item }> = ({ item }) =>
  item.image && !item.drawn ? (
    <FadeImg
      src={item.image}
      alt=""
      referrerPolicy="no-referrer"
      className="size-12 shrink-0 object-cover bg-white rounded-xl"
    />
  ) : (
    <span className="grid place-items-center size-12 shrink-0 rounded-xl bg-(--w-plate)">
      <CategoryArt category={item.category} className="size-8" />
    </span>
  );

/** The thing, then its question, asked like a message */
const Asked: FC<{ step: Step }> = ({ step }) => (
  <div className="flex flex-col gap-4">
    <div className="flex items-center gap-3">
      <Thumb item={step.item} />
      <span className="text-lg leading-snug line-clamp-2 text-(--w-deep)">
        {step.item.name}
      </span>
    </div>
    {step.kind === 'asked' ? (
      <div className="self-start flex items-end gap-2 max-w-[90%]">
        {step.asked.askedBy && <Avatar user={step.asked.askedBy} size="xs" />}
        <p className="flex flex-col gap-0.5 px-4 py-3 rounded-2xl rounded-bl-md bg-(--w-banner) text-lg leading-snug break-words">
          <span className="text-xs italic text-(--w-soft)">
            {step.asked.askedBy ? firstName(step.asked.askedBy) : 'a friend'}{' '}
            asks
          </span>
          {step.asked.question}
        </p>
      </div>
    ) : (
      <p className="self-start max-w-[90%] px-4 py-3 rounded-2xl rounded-bl-md bg-(--w-card) text-lg leading-snug">
        {promptOf(step.question)}
      </p>
    )}
  </div>
);

/** How many there are, one segment each: answered ones inked, skipped ones faint */
const Progress: FC<{
  steps: Array<Step>;
  replies: Array<Reply | undefined>;
  at: number;
  /** Any it's been to can be gone back to */
  furthest: number;
  goTo: (i: number) => void;
}> = ({ steps, replies, at, furthest, goTo }) => (
  <div className="flex flex-col gap-1.5">
    {/* Back sits up here by the count, out of the way of a phone's keyboard */}
    <div className="flex items-center gap-1 min-h-8">
      {at > 0 && (
        <button
          type="button"
          aria-label="back"
          title="back"
          onClick={() => goTo(at - 1)}
          className="wish-press grid place-items-center size-8 -ml-1.5 rounded-full cursor-pointer text-(--w-ink) hover:bg-(--w-banner)"
        >
          <FontAwesomeIcon icon={faChevronLeft} className="text-sm" />
        </button>
      )}
      <p className="text-sm italic text-(--w-soft)">
        {at < steps.length ? `${at + 1} of ${steps.length}` : 'all done'}
      </p>
    </div>
    <div
      role="progressbar"
      aria-valuemin={1}
      aria-valuemax={steps.length}
      aria-valuenow={Math.min(at + 1, steps.length)}
      className="flex gap-1"
    >
      {steps.map((s, i) => (
        <button
          key={i}
          type="button"
          tabIndex={-1}
          aria-hidden
          disabled={i > furthest}
          onClick={() => goTo(i)}
          className="flex-1 py-1.5 cursor-pointer disabled:cursor-default"
          title={promptFor(s)}
        >
          <span className="block h-1.5 rounded-full overflow-hidden bg-(--w-card)">
            <span
              className={cn(
                'block h-full rounded-full transition-[width,background-color] duration-500 ease-[cubic-bezier(0.3,0.7,0.2,1)]',
                i === at
                  ? 'bg-(--w-deep)/50'
                  : typeof replies[i] === 'string'
                    ? 'bg-(--w-ink)'
                    : 'bg-(--w-chip)',
              )}
              style={{ width: i <= furthest ? '100%' : '0%' }}
            />
          </span>
        </button>
      ))}
    </div>
  </div>
);

/** The end: every question and what was said, each tapped to go back and change it */
const Summary: FC<{
  steps: Array<Step>;
  replies: Array<Reply | undefined>;
  goTo: (i: number) => void;
}> = ({ steps, replies, goTo }) => (
  <div className="flex flex-col gap-4">
    <p className="text-2xl leading-tight text-balance">
      {steps.length === 0
        ? 'nothing to ask: every thing is settled.'
        : "that's everything. givers will see your answers on each thing."}
    </p>
    {steps.length > 0 && (
      <ul className="flex flex-col rounded-3xl bg-(--w-card) divide-y divide-(--w-chip) overflow-hidden">
        {steps.map((s, i) => {
          const reply = replies[i];
          return (
            <li key={i}>
              <button
                type="button"
                onClick={() => goTo(i)}
                className="flex items-start gap-3 w-full px-4 py-3 text-left cursor-pointer hover:bg-(--w-banner)"
              >
                <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                  <span className="text-sm italic leading-snug text-(--w-soft) truncate">
                    {s.item.name}
                  </span>
                  <span className="leading-snug break-words">
                    {promptFor(s)}
                  </span>
                  <span
                    className={cn(
                      'leading-snug break-words',
                      typeof reply === 'string'
                        ? 'text-(--w-deep)'
                        : 'italic text-(--w-soft)',
                    )}
                  >
                    {typeof reply === 'string'
                      ? reply
                      : s.kind === 'asked'
                        ? 'for later'
                        : 'skipped'}
                  </span>
                </span>
                <span className="pt-0.5 text-sm text-(--w-soft) underline decoration-dotted">
                  change
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    )}
  </div>
);

/** The round arrow on to the next, by the answer box: inked when going on saves an answer */
const Arrow: FC<{
  icon: IconDefinition;
  label: string;
  onClick: () => void;
  loud?: boolean;
  className?: string;
}> = ({ icon, label, onClick, loud, className }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    onClick={onClick}
    // Tapped while typing, the box keeps its focus, so the keyboard doesn't drop and pop
    // back up between questions
    onMouseDown={(e) => e.preventDefault()}
    className={cn(
      'wish-press grid place-items-center shrink-0 size-11 rounded-full cursor-pointer transition-colors duration-200',
      loud
        ? 'bg-(--w-ink) text-(--w-cream) hover:bg-[#463d36]'
        : 'bg-(--w-card) text-(--w-ink) hover:bg-(--w-banner)',
      className,
    )}
  >
    <FontAwesomeIcon icon={icon} className="text-lg" />
  </button>
);

export const AnswerQuestions: FC<{
  list: WishList;
  onClose: () => void;
  /** Taken away from outside (the browser's back button): it slides away */
  gone?: boolean;
}> = ({ list, onClose, gone }) => {
  const edit = useEditItem(list.id);
  const answerAsked = useAnswerQuestion(list.id);
  // The questions as they were when it opened: answering doesn't reshuffle them
  const [steps] = useState<Array<Step>>(() => stepsOf(askable(list)));
  // What was said to each, by its place; undefined for not got to yet
  const [replies, setReplies] = useState<Array<Reply | undefined>>([]);
  const [at, setAt] = useState(0);
  const [furthest, setFurthest] = useState(0);
  // Which way it last moved, for the side the next one slides in from
  const [dir, setDir] = useState<1 | -1>(1);
  const step = steps.at(at);
  const done = !step;
  const said = replies[at];
  const [typed, setTyped] = useState('');
  const [failed, setFailed] = useState(false);
  // "done" at the end: it slides away like the X does
  const [finished, setFinished] = useState(false);

  // Saves go one after another, each with all of its thing's answers so far, so a
  // quick run of taps lands in order
  const answered = useRef(new Map<number, Partial<Record<string, string>>>());
  const queue = useRef(Promise.resolve());
  const latest = useRef(list);
  latest.current = list;
  const save = (itemId: number, answers: Partial<Record<string, string>>) => {
    const now = { ...answered.current.get(itemId), ...answers };
    answered.current.set(itemId, now);
    queue.current = queue.current.then(async () => {
      // As it is now: changed meanwhile (or gone) shouldn't be undone
      const item = latest.current.items.find((i) => i.id === itemId);
      if (!item) return;
      const input: ItemInput = {
        name: item.name,
        url: item.url,
        image: item.image,
        drawn: item.drawn,
        price: item.price,
        note: item.note,
        starred: item.starred,
        quantity: item.quantity,
        details: { ...item.details, ...now },
        forWhom: item.forWhom,
      };
      try {
        await edit.mutateAsync({ itemId, item: input });
      } catch {
        setFailed(true);
      }
    });
  };

  // A giver's question saves its own answer; skipped, it waits for another time
  const saveAsked = (s: Extract<Step, { kind: 'asked' }>, answer: string) => {
    queue.current = queue.current.then(async () => {
      try {
        await answerAsked.mutateAsync({
          itemId: s.item.id,
          questionId: s.asked.id,
          answer,
        });
      } catch {
        setFailed(true);
      }
    });
  };

  const goTo = (i: number) => {
    const to = Math.max(0, Math.min(i, steps.length));
    setDir(to < at ? -1 : 1);
    setAt(to);
    setFurthest((f) => Math.max(f, to));
    // What was typed comes back in its box; a choice shows as its chip, picked
    const back = replies[to];
    const there = steps.at(to);
    const picked =
      there?.kind === 'detail' && there.question.choices?.includes(back ?? '');
    setTyped(typeof back === 'string' && !picked ? back : '');
  };

  const reply = (answer: Reply) => {
    if (!step) return;
    if (answer !== said) {
      if (step.kind === 'asked') {
        // A giver's question, once answered, stays answered: a skip on the way back
        // through leaves what was said
        if (answer !== null) saveAsked(step, answer);
      } else save(step.item.id, { [step.question.key]: answer ?? '' });
    }
    const kept = step.kind === 'asked' && answer === null ? said : answer;
    setReplies((r) => {
      const next = [...r];
      next[at] = kept ?? null;
      return next;
    });
    goTo(at + 1);
  };

  // The typing box ready for each question as it slides in
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
  }, [at]);

  const question = step?.kind === 'detail' ? step.question : null;
  const choices = question?.choices ?? [];
  const answer = typed.trim();
  // What going on says: what's typed, or the choice already picked on the way back
  // through; with neither it's a skip
  const ahead: Reply =
    answer || (said && question?.choices?.includes(said) ? said : null);

  return (
    <Drawer
      title="a few questions"
      // One height on a phone, whichever question's up, so it doesn't jump as they go by
      // (wide, it's the screen's height already)
      className="h-[80%] sm:h-auto"
      onClose={onClose}
      done={finished || gone}
      // No bar of buttons while answering: on a phone it'd ride up on the keyboard and
      // squeeze the question. Back is by the count, on is beside the answer box. Only the
      // end, with no box to type in, has a button along the bottom.
      footer={
        done && (
          <Button
            className="flex-1"
            icon={faCheck}
            onClick={() => setFinished(true)}
          >
            done
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-6">
        <Progress
          steps={steps}
          replies={replies}
          at={at}
          furthest={furthest}
          goTo={goTo}
        />
        {/* Keyed by where it's at, so each slides in fresh from the way it's going */}
        <div
          key={at}
          aria-live="polite"
          className="flex flex-col gap-5 motion-safe:animate-slide"
          style={{ '--slide-from': dir } as CSSProperties}
        >
          {done ? (
            <Summary steps={steps} replies={replies} goTo={goTo} />
          ) : (
            <>
              <Asked step={step} />
              {choices.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {choices.map((choice) => (
                    <Chip
                      key={choice}
                      on={said === choice}
                      aria-pressed={said === choice}
                      onClick={() => reply(choice)}
                      className="px-3.5 py-2"
                    >
                      {choice}
                    </Chip>
                  ))}
                </div>
              )}
              {/* One way forward, beside the box like a message's send: it saves what's
                  typed or, with nothing, skips. A choice tapped moves on by itself. */}
              <div className="flex items-center gap-2">
                {!question?.only && (
                  <form
                    id="wish-answer"
                    className="flex-1 min-w-0"
                    onSubmit={(e) => {
                      e.preventDefault();
                      reply(ahead);
                    }}
                  >
                    <input
                      ref={input}
                      aria-label={promptFor(step)}
                      placeholder={
                        question
                          ? (question.placeholder ??
                            (choices.length ? 'or type it' : 'type it'))
                          : 'your answer, for every giver to see'
                      }
                      maxLength={question ? MAX_ANSWER : MAX_ASKED_ANSWER}
                      value={typed}
                      onChange={(e) => setTyped(e.target.value)}
                      className="wish-field w-full py-2.5 text-base"
                    />
                  </form>
                )}
                <Arrow
                  icon={faChevronRight}
                  label={
                    ahead !== null
                      ? 'next'
                      : step.kind === 'asked'
                        ? 'later'
                        : 'skip'
                  }
                  loud={ahead !== null}
                  onClick={() => reply(ahead)}
                  className="ml-auto"
                />
              </div>
            </>
          )}
          {failed && (
            <Message error>
              some answers didn't save. open the thing to check it.
            </Message>
          )}
        </div>
      </div>
    </Drawer>
  );
};
