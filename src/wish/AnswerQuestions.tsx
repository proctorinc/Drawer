// Going through every open question on a list in one sitting, like a chat: one thing's
// question at a time, answered with a tap or a few words, or skipped. Either way it's
// settled and isn't asked again (a skip is saved as a blank answer, which givers never
// see). Each answer saves as it's given, so closing halfway keeps what's done.
import { useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPaperPlane } from '@fortawesome/free-solid-svg-icons';
import { useEditItem } from './api';
import { CategoryArt } from './CategoryArt';
import { calm } from './motion';
import { openQuestions, promptOf } from './questions';
import { Button, Chip, Drawer, FadeImg, Message } from './ui';
import type { Question } from './questions';
import type { Item, ItemInput, WishList } from './types';
import type { FC } from 'react';
import { cn } from '@/utils';

const MAX_ANSWER = 60;

type Step = { item: Item; question: Question };

/** What was said back to a question: an answer, or null for a skip */
type Reply = string | null;

/** The things on a list whose runner can still be asked something, and how many */
export const askable = (list: WishList) =>
  list.role === 'admin'
    ? list.items.filter(
        (i) => i.canEdit && !i.suggestedBy && !i.extra && !i.claim,
      )
    : [];

export const openCount = (items: Array<Item>) =>
  items.reduce((n, item) => n + openQuestions(item).length, 0);

const Thumb: FC<{ item: Item }> = ({ item }) =>
  item.image ? (
    <FadeImg
      src={item.image}
      alt=""
      referrerPolicy="no-referrer"
      className="size-10 shrink-0 object-cover bg-white rounded-xl"
    />
  ) : (
    <span className="grid place-items-center size-10 shrink-0 rounded-xl bg-(--w-plate)">
      <CategoryArt category={item.category} className="size-7" />
    </span>
  );

const Asked: FC<{ step: Step; first: boolean }> = ({ step, first }) => (
  <div className="flex flex-col gap-2 animate-rise">
    {/* A new thing: what it is, then its first question */}
    {first && (
      <div className="flex items-center gap-2.5 pt-3">
        <Thumb item={step.item} />
        <span className="leading-snug line-clamp-2 text-(--w-deep)">
          {step.item.name}
        </span>
      </div>
    )}
    <p className="self-start max-w-[85%] px-4 py-2.5 rounded-2xl rounded-bl-md bg-(--w-card) leading-snug">
      {promptOf(step.question)}
    </p>
  </div>
);

const Replied: FC<{ reply: Reply }> = ({ reply }) =>
  reply === null ? (
    <p className="self-end px-4 py-2 rounded-2xl rounded-br-md border-[1.5px] border-dashed border-(--w-line) text-sm italic text-(--w-soft) animate-rise">
      skipped
    </p>
  ) : (
    <p className="self-end max-w-[85%] px-4 py-2.5 rounded-2xl rounded-br-md bg-(--w-ink) text-(--w-cream) leading-snug break-words animate-rise">
      {reply}
    </p>
  );

export const AnswerQuestions: FC<{
  list: WishList;
  onClose: () => void;
}> = ({ list, onClose }) => {
  const edit = useEditItem(list.id);
  // The questions as they were when it opened: answering doesn't reshuffle them
  const [steps] = useState<Array<Step>>(() =>
    askable(list).flatMap((item) =>
      openQuestions(item).map((question) => ({ item, question })),
    ),
  );
  const [replies, setReplies] = useState<Array<Reply>>([]);
  const [typed, setTyped] = useState('');
  const [failed, setFailed] = useState(false);
  const at = replies.length;
  const step = steps.at(at);
  const done = !step;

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
        price: item.price,
        note: item.note,
        starred: item.starred,
        quantity: item.quantity,
        details: { ...item.details, ...now },
      };
      try {
        await edit.mutateAsync({ itemId, item: input });
      } catch {
        setFailed(true);
      }
    });
  };

  const reply = (answer: Reply) => {
    if (!step) return;
    save(step.item.id, { [step.question.key]: answer ?? '' });
    setReplies((r) => [...r, answer]);
    setTyped('');
  };
  // The rest of this thing's questions, skipped at once
  const rest = step
    ? steps.slice(at).filter((s) => s.item.id === step.item.id)
    : [];
  const skipRest = () => {
    if (!step) return;
    save(
      step.item.id,
      Object.fromEntries(rest.map((s) => [s.question.key, ''])),
    );
    setReplies((r) => [...r, ...rest.map(() => null)]);
    setTyped('');
  };

  // The newest message in view, and the typing box ready for it
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({
      block: 'end',
      behavior: calm() ? 'auto' : 'smooth',
    });
    input.current?.focus({ preventScroll: true });
  }, [at]);

  const left = steps.length - at;
  const choices = step?.question.choices ?? [];

  return (
    <Drawer
      title="a few questions"
      sub={
        done
          ? 'all settled'
          : `${left} to go · answer or skip, only answers show`
      }
      onClose={onClose}
      footer={
        done ? (
          <Button className="flex-1" onClick={onClose}>
            done
          </Button>
        ) : (
          <div className="flex flex-col gap-2.5 w-full">
            {choices.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {choices.map((choice) => (
                  <Chip
                    key={choice}
                    on={false}
                    onClick={() => reply(choice)}
                    className="px-3.5 py-2 text-sm"
                  >
                    {choice}
                  </Chip>
                ))}
              </div>
            )}
            {!step.question.only && (
              <form
                className="flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (typed.trim()) reply(typed.trim());
                }}
              >
                <input
                  ref={input}
                  aria-label={promptOf(step.question)}
                  placeholder={
                    step.question.placeholder ??
                    (choices.length ? 'or type it' : 'type it')
                  }
                  maxLength={MAX_ANSWER}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  className="wish-field flex-1 py-2.5 text-base"
                />
                <button
                  type="submit"
                  aria-label="answer"
                  title="answer"
                  disabled={!typed.trim()}
                  className="wish-press grid place-items-center shrink-0 size-11 rounded-full bg-(--w-ink) text-(--w-cream) cursor-pointer disabled:bg-(--w-chip) disabled:text-(--w-soft) disabled:cursor-default"
                >
                  <FontAwesomeIcon icon={faPaperPlane} className="text-sm" />
                </button>
              </form>
            )}
            <div className="flex items-center gap-3">
              <Button variant="soft" size="sm" onClick={() => reply(null)}>
                skip
              </Button>
              {rest.length > 1 && (
                <button
                  type="button"
                  onClick={skipRest}
                  className="text-sm text-(--w-soft) underline decoration-dotted hover:text-(--w-ink) cursor-pointer"
                >
                  skip the rest for this one
                </button>
              )}
            </div>
          </div>
        )
      }
    >
      <div aria-live="polite" className="flex flex-col gap-2">
        {steps.slice(0, at + 1).map((s, i) => (
          <div key={i} className="flex flex-col gap-2">
            <Asked
              step={s}
              first={i === 0 || steps[i - 1].item.id !== s.item.id}
            />
            {i < at && <Replied reply={replies[i]} />}
          </div>
        ))}
        {done && (
          <p
            className={cn(
              'self-start max-w-[85%] mt-3 px-4 py-2.5 rounded-2xl rounded-bl-md bg-(--w-card) leading-snug animate-rise',
            )}
          >
            {steps.length === 0
              ? 'nothing to ask: every thing is settled.'
              : "that's everything. givers will see your answers on each thing."}
          </p>
        )}
        {failed && (
          <Message error>
            some answers didn't save. open the thing to check it.
          </Message>
        )}
        <div ref={end} />
      </div>
    </Drawer>
  );
};
