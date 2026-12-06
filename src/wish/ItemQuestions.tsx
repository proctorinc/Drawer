// Givers' own questions about a thing, in its sheet: everyone who sees the thing sees them
// and their answers, so one answer does for every giver. Givers ask here; whoever runs the
// thing answers here too, or all at once from the list's questions.
import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPaperPlane, faXmark } from '@fortawesome/free-solid-svg-icons';
import { useAnswerQuestion, useAskQuestion, useRemoveQuestion } from './api';
import { useNote } from './motion';
import { Avatar, Message, firstName } from './ui';
import * as sound from './sound';
import type { AskedQuestion, Item, WishList } from './types';
import type { FC } from 'react';
import { cn } from '@/utils';

/** The server's limits (questions.go) */
const MAX_QUESTION = 200;
const MAX_ANSWER = 300;

/** A one-line box with a send button, for a question or an answer */
const Typer: FC<{
  label: string;
  placeholder: string;
  max: number;
  busy: boolean;
  initial?: string;
  onSend: (text: string) => Promise<unknown>;
}> = ({ label, placeholder, max, busy, initial = '', onSend }) => {
  const [text, setText] = useState(initial);
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const t = text.trim();
        if (!t || busy) return;
        onSend(t).then(
          () => setText(''),
          () => {},
        );
      }}
    >
      <input
        aria-label={label}
        placeholder={placeholder}
        maxLength={max}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="wish-field flex-1 min-w-0 py-2.5 text-base"
      />
      <button
        type="submit"
        aria-label={label}
        title={label}
        disabled={!text.trim() || busy}
        className="wish-press grid place-items-center shrink-0 size-11 rounded-full bg-(--w-ink) text-(--w-cream) cursor-pointer disabled:bg-(--w-chip) disabled:text-(--w-soft) disabled:cursor-default"
      >
        <FontAwesomeIcon icon={faPaperPlane} className="text-sm" />
      </button>
    </form>
  );
};

const QuestionRow: FC<{
  list: WishList;
  item: Item;
  q: AskedQuestion;
}> = ({ list, item, q }) => {
  const answer = useAnswerQuestion(list.id);
  const remove = useRemoveQuestion(list.id);
  const note = useNote();
  const [changing, setChanging] = useState(false);
  // Whoever asked takes it back; its runner can clear it away
  const removable = q.mine || item.canEdit;
  const answering = item.canEdit && (!q.answer || changing);
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex items-start gap-2">
        {q.askedBy ? (
          <Avatar user={q.askedBy} size="xs" />
        ) : (
          <span className="grid place-items-center shrink-0 size-6 rounded-full bg-(--w-chip) text-xs text-(--w-soft)">
            ?
          </span>
        )}
        <p className="flex-1 min-w-0 leading-snug break-words">
          <span className="text-sm text-(--w-soft)">
            {q.mine ? 'you' : q.askedBy ? firstName(q.askedBy) : 'a friend'}
            :{' '}
          </span>
          {q.question}
        </p>
        {removable && (
          <button
            type="button"
            aria-label={
              q.mine ? 'take back your question' : 'clear this question'
            }
            title={q.mine ? 'take it back' : 'clear it'}
            disabled={remove.isPending}
            onClick={() =>
              remove.mutate(
                { itemId: item.id, questionId: q.id },
                {
                  onSuccess: () => {
                    sound.removed();
                    note(q.mine ? 'question taken back' : 'question cleared');
                  },
                },
              )
            }
            className="grid place-items-center shrink-0 size-7 -mt-0.5 rounded-full text-xs text-(--w-soft) hover:bg-(--w-banner) hover:text-(--w-ink) cursor-pointer"
          >
            <FontAwesomeIcon icon={faXmark} />
          </button>
        )}
      </div>
      {q.answer && !changing && (
        <div className="flex items-start gap-2 pl-8">
          <p className="flex-1 min-w-0 px-3.5 py-2 rounded-2xl rounded-tl-md bg-(--w-card) leading-snug break-words whitespace-pre-line">
            {q.answer}
          </p>
          {item.canEdit && (
            <button
              type="button"
              onClick={() => setChanging(true)}
              className="shrink-0 pt-2 text-sm text-(--w-soft) underline decoration-dotted hover:text-(--w-ink) cursor-pointer"
            >
              change
            </button>
          )}
        </div>
      )}
      {!q.answer && !item.canEdit && (
        <p className="pl-8 text-sm italic text-(--w-soft)">not answered yet</p>
      )}
      {answering && (
        <div className="pl-8">
          <Typer
            label="answer"
            placeholder="your answer, for every giver to see"
            max={MAX_ANSWER}
            busy={answer.isPending}
            initial={q.answer}
            onSend={(text) =>
              answer
                .mutateAsync({
                  itemId: item.id,
                  questionId: q.id,
                  answer: text,
                })
                .then(() => {
                  sound.saved();
                  setChanging(false);
                })
            }
          />
        </div>
      )}
      {answer.isError && <Message error>{answer.error.message}</Message>}
      {remove.isError && <Message error>{remove.error.message}</Message>}
    </li>
  );
};

/** Whether this person can ask about a thing: a giver, on a list still going */
const canAsk = (list: WishList, item: Item) =>
  list.role === 'giver' && !item.canEdit && !list.ended;

export const ItemQuestions: FC<{ list: WishList; item: Item }> = ({
  list,
  item,
}) => {
  const ask = useAskQuestion(list.id);
  const note = useNote();
  const asking = canAsk(list, item);
  if (item.questions.length === 0 && !asking) return null;
  return (
    <section aria-label="questions" className="flex flex-col gap-1">
      <h3 className="text-lg text-(--w-deep)">questions</h3>
      {item.questions.length > 0 && (
        <ul
          className={cn(
            'flex flex-col divide-y divide-(--w-plate)',
            asking && 'pb-1',
          )}
        >
          {item.questions.map((q) => (
            <QuestionRow key={q.id} list={list} item={item} q={q} />
          ))}
        </ul>
      )}
      {asking && (
        <div className="flex flex-col gap-1.5 pt-1">
          <Typer
            label="ask"
            placeholder={
              item.questions.length > 0
                ? 'ask something else'
                : 'ask about it: which size, which color…'
            }
            max={MAX_QUESTION}
            busy={ask.isPending}
            onSend={(question) =>
              ask.mutateAsync({ itemId: item.id, question }).then(() => {
                sound.added();
                note('asked: everyone will see the answer');
              })
            }
          />
          {ask.isError && <Message error>{ask.error.message}</Message>}
        </div>
      )}
    </section>
  );
};
