import { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faFire, faTrophy } from '@fortawesome/free-solid-svg-icons';
import { formatSolveTime, useMiniHeatmap, useTodayMini } from './api';
import { CheckTimeline, ChecksUsed } from './checks';
import { HeatGrid } from './Heatmap';
import { MiniMessage } from './MiniMessage';
import { SectionHead } from './paper';
import { SCROLL_END } from './ui';
import type { FC } from 'react';
import type { Direction, MiniClue, MiniPuzzle } from './types';
import { cn } from '@/utils';

/** The squares a clue's word covers */
const cellsOf = (clue: MiniClue, width: number) =>
  Array.from({ length: clue.length }, (_, i) =>
    clue.direction === 'across'
      ? clue.row * width + clue.col + i
      : (clue.row + i) * width + clue.col,
  );

/** Your time, any checks and where they went, and the way to everyone's standings */
const YourFinish: FC<{ puzzle: MiniPuzzle }> = ({ puzzle }) => {
  const solve = puzzle.solve;
  // Today's standings are the home page
  const isToday = useTodayMini().data?.day === puzzle.day;
  if (!solve) return null;
  return (
    <div className="flex flex-col gap-1.5 w-full px-3 pt-2 pb-1.5 bg-butter border-2 border-ink rounded-sketch">
      <div className="flex items-center gap-2">
        <b className="font-accent text-2xl leading-none">solved</b>
        <span>
          in{' '}
          <b className="font-accent text-xl tabular-nums">
            {formatSolveTime(solve.seconds)}
          </b>
        </span>
        <ChecksUsed
          checks={solve.checks}
          assisted={solve.assisted}
          className="text-base"
        />
        <Link
          {...(isToday
            ? ({ to: '/mini' } as const)
            : ({
                to: '/mini/$day/standings',
                params: { day: puzzle.day },
              } as const))}
          className="press ml-auto flex items-center gap-1.5 px-3 py-1 bg-white border-2 border-ink rounded-sketch-alt shadow-pencil-sm font-accent font-bold text-lg leading-none"
        >
          <FontAwesomeIcon icon={faTrophy} className="text-sm" />
          standings
        </Link>
      </div>
      <CheckTimeline seconds={solve.seconds} checks={solve.checks} labels />
    </div>
  );
};

const ClueList: FC<{
  title: string;
  clues: Array<MiniClue>;
  picked: MiniClue | undefined;
  onPick: (clue: MiniClue) => void;
}> = ({ title, clues, picked, onPick }) => {
  return (
    <section className="flex flex-col gap-1">
      <SectionHead>{title}</SectionHead>
      <ol className="flex flex-col">
        {clues.map((clue) => {
          const isPicked = clue === picked;
          return (
            <li key={clue.number}>
              <button
                type="button"
                aria-pressed={isPicked}
                onClick={() => onPick(clue)}
                className={cn(
                  'flex gap-2.5 w-full px-2 py-1 text-left leading-snug border-2 rounded-sketch-alt cursor-pointer',
                  isPicked ? 'bg-sky border-ink' : 'border-transparent',
                )}
              >
                <b className="w-5 flex-none font-accent text-lg leading-tight text-right">
                  {clue.number}
                </b>
                <span>{clue.text}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
};

/**
 * A puzzle you've finished, to look back over: where everyone got stuck, as heat on your
 * filled-in grid, and every clue. Tap a square or a clue to pair them up; there's nothing
 * left to type. The standings are a tap away, on their own page.
 */
const MiniSolvedView: FC<{ puzzle: MiniPuzzle }> = ({ puzzle }) => {
  const heatmap = useMiniHeatmap(puzzle.day);
  const across = puzzle.clues.filter((clue) => clue.direction === 'across');
  const down = puzzle.clues.filter((clue) => clue.direction === 'down');
  const [cursor, setCursor] = useState(() =>
    across[0] ? across[0].row * puzzle.width + across[0].col : 0,
  );
  const [direction, setDirection] = useState<Direction>('across');

  // The clue through a square, each way
  const clueAt = useMemo(() => {
    const map = new Map<string, MiniClue>();
    for (const clue of puzzle.clues) {
      for (const cell of cellsOf(clue, puzzle.width)) {
        map.set(`${cell}-${clue.direction}`, clue);
      }
    }
    return (cell: number, way: Direction) => map.get(`${cell}-${way}`);
  }, [puzzle]);

  const picked =
    clueAt(cursor, direction) ??
    clueAt(cursor, direction === 'across' ? 'down' : 'across');

  const select = (cell: number) => {
    const other = direction === 'across' ? 'down' : 'across';
    if (cell === cursor && clueAt(cell, other)) {
      setDirection(other);
    } else {
      setCursor(cell);
      if (!clueAt(cell, direction)) setDirection(other);
    }
  };
  const pick = (clue: MiniClue) => {
    setCursor(clue.row * puzzle.width + clue.col);
    setDirection(clue.direction);
  };

  return (
    // The frame holds still, so this scrolls inside it
    <div
      className={cn(
        'flex flex-col gap-4 self-stretch -mx-4 px-4 overflow-y-auto overscroll-contain',
        SCROLL_END,
      )}
    >
      <YourFinish puzzle={puzzle} />
      <section className="flex flex-col gap-2">
        <SectionHead
          aside={
            heatmap.data && (
              <span className="font-sans text-sm text-pencil">
                {heatmap.data.solvers}{' '}
                {heatmap.data.solvers === 1 ? 'solver' : 'solvers'}
              </span>
            )
          }
        >
          <FontAwesomeIcon icon={faFire} />
          <span>where people got stuck</span>
        </SectionHead>
        {heatmap.isError && (
          <MiniMessage error>{heatmap.error.message}</MiniMessage>
        )}
        <HeatGrid
          puzzle={puzzle}
          heatmap={heatmap.data?.solvers ? heatmap.data : undefined}
          word={picked ? cellsOf(picked, puzzle.width) : []}
          cursor={cursor}
          onSelect={select}
        />
        {/* Always two lines tall, so picking a clue never moves what's below */}
        <p className="flex items-center gap-2 h-[calc(2lh+1rem)] px-3 py-1.5 bg-sky border-2 border-ink rounded-sketch-alt leading-snug">
          {picked && (
            <span
              key={`${picked.number}${picked.direction}`}
              className="flex gap-2 animate-pop"
            >
              <b className="font-accent text-lg leading-tight">
                {picked.number}
                {picked.direction === 'across' ? 'A' : 'D'}
              </b>
              <span className="line-clamp-2">{picked.text}</span>
            </span>
          )}
        </p>
      </section>
      <ClueList title="across" clues={across} picked={picked} onPick={pick} />
      <ClueList title="down" clues={down} picked={picked} onPick={pick} />
    </div>
  );
};

export default MiniSolvedView;
