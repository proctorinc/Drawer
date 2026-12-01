// What Late Edition is and how it works beyond the grid: a mini a day, racing friends
// and the weekly special. Opens by itself the first time you're on the front page or the
// archive in this browser, then from the question mark in the masthead. Playing a puzzle
// has its own rules (Rules.tsx).
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faHourglassHalf, faStar } from '@fortawesome/free-solid-svg-icons';
import { SolveTime } from './Leaderboard';
import ProfilePic from './ProfilePic';
import { Page, PagesModal, hasSeen, useLoop } from './PagesModal';
import { SPECIAL_NAME } from './brand';
import { GridGlyph } from './ui';
import type { FC } from 'react';
import type { User } from '@/api/Api';
import useUser from '@/auth/hooks/useUser';
import { cn } from '@/utils';

const SEEN_KEY = 'late-edition:about-seen';

/** Whether this browser has been through the guide to Late Edition */
export const hasSeenAbout = () => hasSeen(SEEN_KEY);

/** A week of minis: each day's grid getting solved in turn, the special to finish it */
const WEEK = [
  ['#....', '.....', '.....', '.....', '....#'],
  ['.....', '.#...', '.....', '...#.', '.....'],
  ['##...', '#....', '.....', '....#', '...##'],
  ['#...#', '.....', '.....', '.....', '#...#'],
  ['.....', '...#.', '.....', '.#...', '.....'],
  ['#....', '.....', '..#..', '.....', '....#'],
  ['#......', '.......', '...#...', '.......', '...#...', '.......', '......#'],
];
// Sunday first, so the week ends on the Saturday special
const WEEK_DAYS = ['s', 'm', 't', 'w', 't', 'f', 's'];

/** A blank week, a day solved at a time, then a long look at the full week */
const WEEK_STEPS = [800, ...WEEK.slice(1).map(() => 420), 2600];

/** What Late Edition is: a tiny crossword, a new one every day */
const MiniPage = () => {
  const solved = useLoop(WEEK_STEPS);
  return (
    <Page
      title="a mini a day"
      art={
        <ol className="grid grid-cols-7 items-end gap-2 w-full max-w-80">
          {WEEK.map((shape, i) => (
            <li
              key={i}
              className="flex flex-col items-center gap-1 animate-drop"
              style={{ animationDelay: `${i * 0.06}s` }}
            >
              <GridGlyph
                shape={shape}
                solved={i < solved}
                weekend={i === WEEK.length - 1}
                className={cn(
                  'w-full transition-transform duration-300',
                  i === solved - 1 && '-rotate-6 scale-110',
                )}
              />
              <span className="font-accent font-bold text-sm text-pencil">
                {WEEK_DAYS[i]}
              </span>
            </li>
          ))}
        </ol>
      }
    >
      A little crossword, new every day. Most take a minute or two, so
      there&apos;s always time for today&apos;s.
    </Page>
  );
};

/** Made-up friends for the race (sketch faces come from the id) */
const RIVALS = [
  { id: 'late-edition-demo-1', username: 'maya', seconds: 41, checks: [] },
  { id: 'late-edition-demo-2', username: 'jordan', seconds: 47, checks: [30] },
  { id: 'late-edition-demo-3', username: 'sam', seconds: 63, checks: [] },
];
const YOUR_SECONDS = 36;
const ROW_HEIGHT = 48;

/** You solving, your time landing, you climbing to the top, then a long look */
const RACE_STEPS = [1300, 900, 3000];

/** The standings, with you overtaking everyone: fastest first, fewer checks breaking a tie */
const RankPage = () => {
  const me = useUser();
  const step = useLoop(RACE_STEPS);
  const finished = step >= 1;
  const onTop = step >= 2;
  const rows = [
    ...RIVALS.map((rival) => ({
      user: { id: rival.id, username: rival.username } as User,
      seconds: rival.seconds,
      checks: rival.checks,
    })),
    { user: me, seconds: YOUR_SECONDS, checks: [] },
  ];
  // You start at the bottom, then slide up past everyone
  const placeOf = (i: number) =>
    i === rows.length - 1 ? (onTop ? 0 : rows.length - 1) : onTop ? i + 1 : i;

  return (
    <Page
      title="race your friends"
      art={
        <ol
          className="relative w-full max-w-72"
          style={{ height: rows.length * ROW_HEIGHT }}
        >
          {rows.map((row, i) => {
            const you = i === rows.length - 1;
            const place = placeOf(i);
            return (
              <li
                key={row.user.id}
                className={cn(
                  'absolute inset-x-0 flex items-center gap-2.5 h-11 px-2.5 border-2 rounded-sketch-alt',
                  // Glide on the way up; snap back when the race starts over
                  onTop &&
                    'transition-[top] duration-700 ease-[var(--ease-spring)]',
                  you
                    ? 'z-10 bg-butter border-ink shadow-pencil-sm'
                    : 'bg-white border-ink',
                )}
                style={{ top: place * ROW_HEIGHT }}
              >
                <span className="w-4 font-accent font-bold text-lg text-center">
                  {place + 1}
                </span>
                <ProfilePic user={row.user} size="sm" />
                <span className="flex-1 min-w-0 text-left truncate">
                  {you ? 'you' : row.user.username}
                </span>
                {you && !finished ? (
                  <span className="flex items-center gap-1.5 text-sm text-pencil">
                    <FontAwesomeIcon
                      icon={faHourglassHalf}
                      className="animate-wiggle"
                    />
                    solving
                  </span>
                ) : (
                  <span
                    key={finished ? 'in' : 'out'}
                    className={cn(you && 'animate-pop')}
                  >
                    <SolveTime seconds={row.seconds} checks={row.checks} />
                  </span>
                )}
              </li>
            );
          })}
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
    pages={[MiniPage, RankPage, SpecialPage]}
    heading="about late edition"
    seenKey={SEEN_KEY}
    onClose={onClose}
  />
);
