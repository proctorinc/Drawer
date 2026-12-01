import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faBolt,
  faCircleCheck,
  faFire,
  faMedal,
  faStopwatch,
  faTableCells,
} from '@fortawesome/free-solid-svg-icons';
import { formatSolveTime, useMiniStats } from './api';
import type { IconDefinition } from '@fortawesome/free-solid-svg-icons';
import type { FC, ReactNode } from 'react';
import type { MiniStats as Stats } from './types';
import { cn } from '@/utils';

/** One number with its icon and what it counts */
const Stat: FC<{
  icon: IconDefinition;
  /** The icon's disc */
  tone: string;
  value: ReactNode;
  label: string;
  note?: string;
}> = ({ icon, tone, value, label, note }) => (
  <div className="flex flex-col items-center gap-1 min-w-0 text-center">
    <span
      className={cn(
        'grid place-items-center size-8 border-2 border-ink rounded-full text-sm',
        tone,
      )}
    >
      <FontAwesomeIcon icon={icon} />
    </span>
    <b className="font-accent text-2xl leading-none tabular-nums">{value}</b>
    <span className="text-xs leading-tight text-pencil">
      {label}
      {note && <span className="block">{note}</span>}
    </span>
  </div>
);

const MEDALS = [
  { label: '1st', tone: 'text-gold-deep' },
  { label: '2nd', tone: 'text-[#8d939e]' },
  { label: '3rd', tone: 'text-[#b56a2c]' },
];

/** How many times you've placed 1st, 2nd and 3rd, and your average time */
const Podium: FC<{ stats: Stats }> = ({ stats }) => (
  <div className="flex items-center justify-between gap-2 pt-2.5 border-t-2 border-dashed border-line">
    <div className="flex items-center gap-3">
      {MEDALS.map(({ label, tone }, i) => (
        <span
          key={label}
          title={`${label} place, ${stats.places[i]} times`}
          className="flex items-center gap-1"
        >
          <FontAwesomeIcon icon={faMedal} className={cn('text-lg', tone)} />
          <b className="font-accent text-xl leading-none tabular-nums">
            {stats.places[i]}
          </b>
          <span className="text-xs text-pencil">{label}</span>
        </span>
      ))}
    </div>
    <span className="flex items-center gap-1.5 text-sm text-pencil">
      <FontAwesomeIcon icon={faStopwatch} />
      avg
      <b className="font-accent text-xl leading-none text-ink tabular-nums">
        {stats.averageSeconds === null
          ? '–'
          : formatSolveTime(stats.averageSeconds)}
      </b>
    </span>
  </div>
);

/**
 * Your Late Edition so far, at the top of the front page: minis solved, your streak,
 * fastest time and clean solves, then your podium finishes against friends.
 */
const MiniStats = () => {
  const stats = useMiniStats();
  // Quietly absent until it's loaded (or if it can't be): it's extra, not the page
  if (!stats.data) return null;
  const s = stats.data;

  return (
    <section
      aria-label="your stats"
      className="flex flex-col gap-2.5 w-full px-3 pt-3 pb-2.5 bg-white border-2 border-ink rounded-sketch animate-rise"
    >
      <div className="grid grid-cols-4 gap-1">
        <Stat
          icon={faTableCells}
          tone="bg-sky"
          value={s.solved}
          label="solved"
        />
        <Stat
          icon={faFire}
          tone={s.streak > 0 ? 'bg-coral text-white' : 'bg-paper text-pencil'}
          value={s.streak}
          label="day streak"
          note={s.bestStreak > s.streak ? `best ${s.bestStreak}` : undefined}
        />
        <Stat
          icon={faBolt}
          tone="bg-butter"
          value={s.bestSeconds === null ? '–' : formatSolveTime(s.bestSeconds)}
          label="fastest"
        />
        <Stat
          icon={faCircleCheck}
          tone="bg-blush"
          value={s.clean}
          label="no checks"
        />
      </div>
      <Podium stats={s} />
    </section>
  );
};

export default MiniStats;
