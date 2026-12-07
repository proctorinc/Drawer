// A little drawing of what kind of thing an item is, for one with no picture of its own.
// The server guesses the kind from its name and link
// (server/internal/apps/wishlist/categories.go). Flat shapes in the app's own colors,
// like its mark: one per category, each on a 48×48 grid.
import type { FC, ReactNode } from 'react';
import type { Category } from './types';
import { cn } from '@/utils';

const ROSE = '#cf7f6a'; // the mark's petals
const SAGE = '#a3ad86';
const DEEP = 'var(--w-deep)';
const GOLD = 'var(--w-gold)';
const CREAM = 'var(--w-cream)';
const LINE = 'var(--w-line)';
/**
 * The plate the drawing sits on, for holes and notches: --w-art-plate where it sits on
 * another color
 */
const PLATE = 'var(--w-art-plate, var(--w-plate))';

const ART: Record<Category, ReactNode> = {
  clothing: (
    <>
      <path
        d="M15 12 20 9.5Q24 14 28 9.5L33 12 40.5 19 36 23.5 33 21V39H15V21L12 23.5 7.5 19Z"
        fill={ROSE}
        stroke={ROSE}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M20 9.5Q24 14 28 9.5"
        fill="none"
        stroke={DEEP}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <rect x="26" y="22" width="5" height="5" rx="1" fill={CREAM} />
    </>
  ),
  shoes: (
    <>
      <path
        d="M6 33V26Q6 20 11 19.5L19 18.5Q22 24.5 30 25.5L37 27Q43 28.5 43 33Z"
        fill={ROSE}
      />
      <rect x="5" y="32" width="39" height="6" rx="3" fill={CREAM} />
      <g stroke={DEEP} strokeWidth="1.6" strokeLinecap="round">
        <path d="M15 21.5 18 24.5" />
        <path d="M18.5 20.5 21.5 23.5" />
      </g>
    </>
  ),
  bags: (
    <>
      <path
        d="M17 20V16.5Q17 10 24 10T31 16.5V20"
        fill="none"
        stroke={DEEP}
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <path
        d="M10 20H38L35.5 38Q35.2 40 33 40H15Q12.8 40 12.5 38Z"
        fill={ROSE}
      />
      <rect x="10" y="20" width="28" height="5" fill={LINE} />
      <circle cx="24" cy="25" r="2.4" fill={GOLD} />
    </>
  ),
  jewelry: (
    <>
      <circle
        cx="24"
        cy="30"
        r="9.5"
        fill="none"
        stroke={GOLD}
        strokeWidth="4"
      />
      <path d="M24 9 30.5 14.5 24 22 17.5 14.5Z" fill={ROSE} />
      <path d="M17.5 14.5H30.5" stroke={CREAM} strokeWidth="1.2" />
    </>
  ),
  beauty: (
    <>
      <path d="M14.5 21V13.5L21.5 9.5V21Z" fill={ROSE} />
      <rect x="14" y="20" width="8" height="7" fill={GOLD} />
      <rect x="12.5" y="26" width="11" height="14" rx="2" fill={DEEP} />
      <rect x="31" y="13" width="6" height="6" rx="1" fill={GOLD} />
      <rect x="27" y="18" width="14" height="22" rx="4.5" fill={LINE} />
      <rect x="30" y="26" width="8" height="6" rx="1" fill={CREAM} />
    </>
  ),
  tech: (
    <>
      <path
        d="M11 30V24A13 13 0 0 1 37 24V30"
        fill="none"
        stroke={DEEP}
        strokeWidth="3"
        strokeLinecap="round"
      />
      <rect x="7.5" y="26" width="8.5" height="13" rx="3.5" fill={ROSE} />
      <rect x="32" y="26" width="8.5" height="13" rx="3.5" fill={ROSE} />
    </>
  ),
  gaming: (
    <>
      <path
        d="M14 15H34Q41.5 15 42.8 25L44 33Q44.8 39 40 39 37 39 34.5 35L32.5 31.5H15.5L13.5 35Q11 39 8 39 3.2 39 4 33L5.2 25Q6.5 15 14 15Z"
        fill={ROSE}
      />
      <rect x="12.75" y="19" width="2.5" height="8" rx=".5" fill={DEEP} />
      <rect x="10" y="21.75" width="8" height="2.5" rx=".5" fill={DEEP} />
      <circle cx="33" cy="21" r="1.9" fill={GOLD} />
      <circle cx="37" cy="24.5" r="1.9" fill={CREAM} />
    </>
  ),
  toys: (
    <>
      <rect x="7" y="26" width="15" height="14" rx="2.5" fill={ROSE} />
      <rect x="25" y="26" width="15" height="14" rx="2.5" fill={GOLD} />
      <rect
        x="16"
        y="11"
        width="15"
        height="14"
        rx="2.5"
        fill={SAGE}
        transform="rotate(-8 23.5 18)"
      />
      <rect x="11" y="29.5" width="7" height="7" rx="1" fill={CREAM} />
      <rect x="29" y="29.5" width="7" height="7" rx="1" fill={CREAM} />
    </>
  ),
  books: (
    <>
      <rect x="7" y="32" width="34" height="7.5" rx="1.5" fill={ROSE} />
      <rect x="35" y="33.5" width="4" height="4.5" fill={CREAM} />
      <rect x="10" y="24.5" width="29" height="7.5" rx="1.5" fill={SAGE} />
      <rect x="33" y="26" width="4" height="4.5" fill={CREAM} />
      <rect x="8.5" y="17" width="30" height="7.5" rx="1.5" fill={GOLD} />
      <rect x="32.5" y="18.5" width="4" height="4.5" fill={CREAM} />
      <rect x="12" y="17" width="2" height="7.5" fill={DEEP} opacity=".35" />
    </>
  ),
  music: (
    <>
      <path d="M19.5 15 40 9V14L19.5 20Z" fill={DEEP} />
      <rect x="19.5" y="15" width="2.5" height="20" fill={DEEP} />
      <rect x="37.5" y="9" width="2.5" height="21" fill={DEEP} />
      <ellipse
        cx="16"
        cy="35"
        rx="6"
        ry="4.5"
        fill={ROSE}
        transform="rotate(-15 16 35)"
      />
      <ellipse
        cx="34"
        cy="30"
        rx="6"
        ry="4.5"
        fill={ROSE}
        transform="rotate(-15 34 30)"
      />
    </>
  ),
  home: (
    <>
      <path d="M24 7Q30 13.5 24 17 18 13.5 24 7Z" fill={GOLD} />
      <path d="M24 17V21" stroke={DEEP} strokeWidth="1.6" />
      <rect x="13" y="20" width="22" height="20" rx="5" fill={ROSE} />
      <rect x="17.5" y="26.5" width="13" height="7" rx="1.5" fill={CREAM} />
    </>
  ),
  kitchen: (
    <>
      <path
        d="M33 23.5H35.5Q40.5 23.5 40.5 29.5T35.5 35.5H33"
        fill="none"
        stroke={ROSE}
        strokeWidth="3.5"
      />
      <rect x="10" y="19" width="24" height="21" rx="4" fill={ROSE} />
      <path
        d="M24 33.5 19.6 29.4Q18 27.5 19.5 25.9 21.5 24.3 24 26.6 26.5 24.3 28.5 25.9 30 27.5 28.4 29.4Z"
        fill={CREAM}
      />
      <g fill="none" stroke={LINE} strokeWidth="2" strokeLinecap="round">
        <path d="M18 15Q16 12 18 9.5T18 4.5" />
        <path d="M25 15Q23 12 25 9.5T25 4.5" />
      </g>
    </>
  ),
  sports: (
    <>
      <rect x="12" y="22.5" width="24" height="3" fill={DEEP} />
      <rect x="9" y="14" width="6.5" height="20" rx="2" fill={ROSE} />
      <rect x="32.5" y="14" width="6.5" height="20" rx="2" fill={ROSE} />
      <rect x="4.5" y="18" width="5" height="12" rx="1.5" fill={LINE} />
      <rect x="38.5" y="18" width="5" height="12" rx="1.5" fill={LINE} />
    </>
  ),
  crafts: (
    <>
      <path
        d="M24 8C35 8 42 15 42 23.5 42 29.5 37.5 31 34.5 29 31.5 27 28 29 29 33 30 37.5 27.5 40 24 40 14 40 6 33 6 24 6 15 13 8 24 8Z"
        fill={LINE}
      />
      <circle cx="15" cy="21" r="3.2" fill={ROSE} />
      <circle cx="22.5" cy="15" r="3.2" fill={GOLD} />
      <circle cx="31.5" cy="16.5" r="3.2" fill={SAGE} />
      <circle cx="15.5" cy="30.5" r="3.2" fill={CREAM} />
    </>
  ),
  tools: (
    <g transform="rotate(-45 24 24)">
      <rect x="21" y="16" width="6" height="28" rx="3" fill={ROSE} />
      <circle cx="24" cy="12" r="8.5" fill={ROSE} />
      <rect x="21" y="2" width="6" height="10" rx="1" fill={PLATE} />
      <circle cx="24" cy="39" r="1.6" fill={PLATE} />
    </g>
  ),
  baby: (
    <>
      <path d="M20 15Q20 7 24 7T28 15Z" fill={LINE} />
      <rect x="16" y="14" width="16" height="5.5" rx="1.5" fill={GOLD} />
      <rect x="17" y="18.5" width="14" height="22" rx="4.5" fill={ROSE} />
      <g stroke={CREAM} strokeWidth="1.6" strokeLinecap="round">
        <path d="M20.5 25H24" />
        <path d="M20.5 29.5H23" />
        <path d="M20.5 34H24" />
      </g>
    </>
  ),
  pets: (
    <g fill={ROSE}>
      <path d="M24 25C30 25 34.5 31 33.5 35.5 32.8 39 28.5 39 24 38 19.5 39 15.2 39 14.5 35.5 13.5 31 18 25 24 25Z" />
      <ellipse
        cx="12.5"
        cy="22"
        rx="3.6"
        ry="4.6"
        transform="rotate(-20 12.5 22)"
      />
      <ellipse
        cx="19.5"
        cy="14"
        rx="3.6"
        ry="4.8"
        transform="rotate(-8 19.5 14)"
      />
      <ellipse
        cx="28.5"
        cy="14"
        rx="3.6"
        ry="4.8"
        transform="rotate(8 28.5 14)"
      />
      <ellipse
        cx="35.5"
        cy="22"
        rx="3.6"
        ry="4.6"
        transform="rotate(20 35.5 22)"
      />
    </g>
  ),
  food: (
    <>
      <path d="M13 26H35L32 40H16Z" fill={GOLD} />
      <g stroke={DEEP} strokeWidth="1.2" opacity=".35">
        <path d="M19.5 27 20.5 40" />
        <path d="M24 27V40" />
        <path d="M28.5 27 27.5 40" />
      </g>
      <path
        d="M12 27Q9.5 19.5 16.5 18.5 17.5 11 24 11.5 30.5 11 31.5 18.5 38.5 19.5 36 27Z"
        fill={ROSE}
      />
      <circle cx="24" cy="9" r="3" fill={DEEP} />
    </>
  ),
  experience: (
    <g transform="rotate(-10 24 24)">
      <rect x="5" y="15" width="38" height="18" rx="3" fill={ROSE} />
      <circle cx="5" cy="24" r="3.2" fill={PLATE} />
      <circle cx="43" cy="24" r="3.2" fill={PLATE} />
      <path
        d="M33 17V31"
        stroke={CREAM}
        strokeWidth="1.6"
        strokeDasharray="2 2"
      />
      <path
        d="M19 18.5 20.8 22.2 24.8 22.7 21.9 25.4 22.6 29.4 19 27.5 15.4 29.4 16.1 25.4 13.2 22.7 17.2 22.2Z"
        fill={GOLD}
      />
    </g>
  ),
  giftcard: (
    <>
      <rect x="6" y="13" width="36" height="24" rx="3.5" fill={ROSE} />
      <rect x="14" y="13" width="4" height="24" fill={GOLD} />
      <path
        d="M16 15Q10 8 9 13 9 16 16 15ZM16 15Q22 8 23 13 23 16 16 15Z"
        fill={GOLD}
      />
      <rect x="26" y="29" width="11" height="3" rx="1.5" fill={CREAM} />
    </>
  ),
  other: (
    <>
      <rect x="10" y="22" width="28" height="18" rx="2" fill={ROSE} />
      <rect x="8" y="16" width="32" height="7.5" rx="2" fill={LINE} />
      <rect x="22" y="16" width="4" height="24" fill={GOLD} />
      <path
        d="M24 16Q17 6 13.5 10.5 12 14.5 24 16ZM24 16Q31 6 34.5 10.5 36 14.5 24 16Z"
        fill={GOLD}
      />
    </>
  ),
};

/** What each category is called, for the drawing's alt text */
const NAMES: Record<Category, string> = {
  clothing: 'clothes',
  shoes: 'shoes',
  bags: 'bags and accessories',
  jewelry: 'jewelry',
  beauty: 'beauty',
  tech: 'tech',
  gaming: 'games',
  toys: 'toys',
  books: 'books',
  music: 'music and movies',
  home: 'home',
  kitchen: 'kitchen',
  sports: 'sports and outdoors',
  crafts: 'arts and crafts',
  tools: 'tools',
  baby: 'baby',
  pets: 'pets',
  food: 'food and drink',
  experience: 'an outing',
  giftcard: 'a gift card',
  other: 'a gift',
};

export const CategoryArt: FC<{ category: Category; className?: string }> = ({
  category,
  className,
}) => {
  // A category from a newer server than this page falls back to the gift box
  const known = category in ART ? category : 'other';
  return (
    <svg
      viewBox="0 0 48 48"
      role="img"
      aria-label={NAMES[known]}
      className={cn('block', className)}
    >
      {ART[known]}
    </svg>
  );
};
