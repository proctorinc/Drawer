import { formatDay, useSaveMiniSolve } from './api';
import type { FC, ReactNode } from 'react';
import type { MiniPuzzle } from './types';
import MiniCrossword from '@/mini/crossword/MiniCrossword';

/** The top of every Late Edition page */
export const MiniHeader: FC<{ title: string; subtitle?: string }> = ({
  title,
  subtitle,
}) => (
  <header className="flex flex-col items-center gap-1 text-center">
    <h1 className="font-accent font-bold text-4xl leading-none">{title}</h1>
    {subtitle && <p className="text-pencil">{subtitle}</p>}
  </header>
);

/** Loading, a puzzle that isn't there, or something that broke */
export const MiniMessage: FC<{ children: ReactNode; error?: boolean }> = ({
  children,
  error,
}) => <p className={error ? 'text-coral' : 'text-pencil'}>{children}</p>;

/** A puzzle to play, with your time once you've solved it */
export const MiniGame: FC<{ puzzle: MiniPuzzle }> = ({ puzzle }) => {
  const save = useSaveMiniSolve(puzzle.nytDate);

  return (
    <>
      <p className="text-pencil">
        the nyt mini from {formatDay(puzzle.nytDate)}
        {puzzle.author && ` · by ${puzzle.author.toLowerCase()}`}
      </p>
      {/* The board sets itself up once, so a different puzzle needs a fresh one */}
      <MiniCrossword
        key={puzzle.nytDate}
        puzzle={puzzle}
        onSolved={(result) => save.mutate(result)}
      />
      {save.isError && (
        <MiniMessage error>
          couldn&apos;t save your time: {save.error.message}
        </MiniMessage>
      )}
    </>
  );
};
