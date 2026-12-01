// How Late Edition works beyond the grid: racing friends, the archive and the weekly
// special. Opens by itself the first time you're on the front page or the
// archive in this browser, then from the question mark in the masthead. Playing a puzzle
// has its own rules (Rules.tsx).
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPlay, faStar } from '@fortawesome/free-solid-svg-icons';
import { formatTime } from './crossword/board';
import { ChecksUsed } from './checks';
import { Page, PagesModal, hasSeen } from './PagesModal';
import { SPECIAL_NAME } from './brand';
import { GridGlyph } from './ui';
import type { FC } from 'react';
import { cn } from '@/utils';

const SEEN_KEY = 'late-edition:about-seen';

/** Whether this browser has been through the guide to Late Edition */
export const hasSeenAbout = () => hasSeen(SEEN_KEY);

/** Every mini so far, stacked up and ready to play */
const ArchivePage = () => (
  <Page
    title="the archive"
    art={
      <div className="relative w-40 h-36">
        {[
          {
            shape: ['#....', '.....', '.....', '.....', '....#'],
            at: 'left-0 top-4 -rotate-6',
          },
          {
            shape: ['.....', '.#...', '.....', '...#.', '.....'],
            at: 'left-10 top-0 rotate-3',
          },
          {
            shape: ['##...', '#....', '.....', '....#', '...##'],
            at: 'left-20 top-6 rotate-6',
          },
        ].map(({ shape, at }, i) => (
          <span
            key={i}
            className={cn('absolute animate-drop', at)}
            style={{ animationDelay: `${i * 0.15}s` }}
          >
            <GridGlyph shape={shape} solved={i === 0} className="w-20" />
          </span>
        ))}
        <span className="absolute right-0 bottom-0 grid place-items-center size-10 bg-ink text-butter border-2 border-ink rounded-sketch-alt shadow-pencil-sm animate-pop [animation-delay:0.5s]">
          <FontAwesomeIcon icon={faPlay} />
        </span>
      </div>
    }
  >
    Every past mini is here. Tap a finished one for its standings.
  </Page>
);

/** The standings drop into place: fastest first, fewer checks breaking a tie */
const RankPage = () => {
  const rows = [
    { name: 'ann', seconds: 38, checks: [] },
    { name: 'bo', seconds: 38, checks: [22] },
    { name: 'cy', seconds: 52, checks: [] },
  ];
  return (
    <Page
      title="race your friends"
      art={
        <ol className="flex flex-col gap-1.5 w-full max-w-64">
          {rows.map((row, i) => (
            <li
              key={row.name}
              className={cn(
                'rules-rank-in flex items-center gap-2.5 px-2.5 py-1 bg-white border-2 border-ink rounded-sketch-alt',
                i === 0 && 'bg-butter',
              )}
              style={{ animationDelay: `${0.15 + i * 0.25}s` }}
            >
              <b className="w-4 font-accent text-lg">{i + 1}</b>
              <span className="flex-1">{row.name}</span>
              <ChecksUsed checks={row.checks} />
              <b className="font-accent text-lg tabular-nums">
                {formatTime(row.seconds)}
              </b>
            </li>
          ))}
        </ol>
      }
    >
      Friends who&apos;ve joined share your standings. Fastest time wins; on the
      same time, fewer checks.
    </Page>
  );
};

/** Once a week the mini grows */
const SpecialPage = () => (
  <Page
    title={`the ${SPECIAL_NAME}`}
    art={
      <div className="relative">
        <GridGlyph
          shape={[
            '#......',
            '.......',
            '...#...',
            '.......',
            '...#...',
            '.......',
            '......#',
          ]}
          weekend
          className="w-32 animate-pop"
        />
        <span className="absolute -top-3 -right-3 grid place-items-center size-9 bg-butter border-2 border-ink rounded-full animate-wiggle">
          <FontAwesomeIcon icon={faStar} />
        </span>
      </div>
    }
  >
    Once a week the mini is bigger. Same rules.
  </Page>
);

/** How Late Edition works, a page at a time */
export const AboutModal: FC<{ onClose: () => void }> = ({ onClose }) => (
  <PagesModal
    pages={[RankPage, ArchivePage, SpecialPage]}
    heading="about late edition"
    seenKey={SEEN_KEY}
    onClose={onClose}
  />
);
