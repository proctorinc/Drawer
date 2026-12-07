// The optional questions for a thing's kind (questions.ts), in the sheet where its runner
// changes it: tap an answer or type one. All of them can stay blank; givers only see
// what's answered.
import { questionsFor } from './questions';
import { Chip } from './ui';
import type { Question } from './questions';
import type { Category } from './types';
import type { FC } from 'react';
import { cn } from '@/utils';

const MAX_ANSWER = 60;

const QuestionRow: FC<{
  question: Question;
  answer: string;
  onAnswer: (answer: string) => void;
}> = ({ question, answer, onAnswer }) => {
  const { choices = [] } = question;
  const typed = choices.includes(answer) ? '' : answer;
  return (
    <div
      role="group"
      aria-label={question.ask}
      className="flex flex-col gap-1.5"
    >
      <span className="px-1 text-sm italic text-(--w-soft)">
        {question.ask}
      </span>
      <div className="flex flex-wrap items-center gap-1.5">
        {choices.map((choice) => (
          <Chip
            key={choice}
            on={answer === choice}
            aria-pressed={answer === choice}
            // Tapping the picked one again unpicks it
            onClick={() => onAnswer(answer === choice ? '' : choice)}
            // On the card, an unpicked one needs the plate's color to stand out
            className={cn(
              'px-3 py-1.5 text-sm',
              answer !== choice && 'bg-(--w-plate) hover:bg-(--w-chip)',
            )}
          >
            {choice}
          </Chip>
        ))}
        {/* Anything the chips don't cover; a question without chips is only this */}
        {!question.only && (
          <input
            aria-label={
              choices.length ? `${question.ask}, other` : question.ask
            }
            placeholder={
              question.placeholder ?? (choices.length ? 'other' : undefined)
            }
            maxLength={MAX_ANSWER}
            value={typed}
            onChange={(e) => onAnswer(e.target.value)}
            className={cn(
              'wish-field bg-(--w-banner) py-1.5 px-3 text-sm',
              choices.length ? 'flex-1 min-w-28' : 'w-full',
            )}
          />
        )}
      </div>
    </div>
  );
};

export const DetailQuestions: FC<{
  category: Category;
  /** Whether it has a link, so "exactly this?" means something */
  linked: boolean;
  details: Partial<Record<string, string>>;
  onChange: (details: Partial<Record<string, string>>) => void;
}> = ({ category, linked, details, onChange }) => (
  <div className="flex flex-col gap-3 pt-3 border-t-[1.5px] border-dashed border-(--w-chip)">
    <p className="px-1 text-sm text-(--w-soft)">
      help them get it right{' '}
      <span className="italic">· only what you answer shows</span>
    </p>
    {questionsFor(category, linked).map((question) => (
      <QuestionRow
        key={question.key}
        question={question}
        answer={details[question.key] ?? ''}
        onAnswer={(answer) => onChange({ ...details, [question.key]: answer })}
      />
    ))}
  </div>
);
