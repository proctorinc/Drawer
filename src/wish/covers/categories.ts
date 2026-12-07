// The drawn backgrounds (./art) sorted into the groups the background picker shows, each
// group's first few on its card. Every drawing belongs to exactly one group
// (src/wish/__tests__/coverCategories.test.ts checks).

export type ArtCategory = {
  id: string;
  title: string;
  /** The drawings in it, by file name, the ones its card shows first */
  art: Array<string>;
};

export const ART_CATEGORIES: Array<ArtCategory> = [
  {
    id: 'holidays',
    title: 'holidays',
    art: [
      'christmas',
      'hanukkah',
      'kwanzaa',
      'new-year',
      'lunar-new-year',
      'valentines',
      'easter',
      'mothers-day',
      'fathers-day',
      'halloween',
      'thanksgiving',
      'diwali',
      'eid',
    ],
  },
  {
    id: 'celebrations',
    title: 'big days',
    art: [
      'birthday',
      'wedding',
      'baby',
      'graduation',
      'anniversary',
      'housewarming',
      'retirement',
      'back-to-school',
    ],
  },
  {
    id: 'seasons',
    title: 'seasons',
    art: ['winter', 'spring', 'summer', 'autumn'],
  },
  {
    id: 'places',
    title: 'places',
    art: [
      'mountains',
      'beach',
      'night-sky',
      'city',
      'desert',
      'camping',
      'travel',
    ],
  },
  {
    id: 'hobbies',
    title: 'hobbies',
    art: [
      'books',
      'music',
      'games',
      'crafts',
      'cooking',
      'coffee',
      'garden',
      'sports',
      'tech',
    ],
  },
  {
    id: 'home',
    title: 'home & style',
    art: ['home', 'fashion', 'beauty', 'kids', 'pets'],
  },
  {
    id: 'patterns',
    title: 'simple',
    art: ['default', 'confetti', 'dots', 'stripes', 'gingham'],
  },
];

/** How a drawing is named in the picker: its file name, in words */
export const artName = (art: string) =>
  (
    ({
      'new-year': "new year's",
      'lunar-new-year': 'lunar new year',
      valentines: "valentine's",
      'mothers-day': "mother's day",
      'fathers-day': "father's day",
      'back-to-school': 'back to school',
      'night-sky': 'night sky',
      default: 'blossoms',
    }) as Partial<Record<string, string>>
  )[art] ?? art.replace(/-/g, ' ');

/** What a background's automatch went on, in a few words */
export const matchedOn = (word: string | null) =>
  word ? `automatched on “${word}”` : 'automatched: the default';
