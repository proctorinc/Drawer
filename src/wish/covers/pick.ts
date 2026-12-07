import type { WishList } from '../types';

// Which drawn background a list gets, from what it's for: an event named in its title
// first ("Hanukkah gifts"), then its occasion, then a theme in its words ("beach",
// "books"), then the season of its date, and a calm default for the rest. Every list has
// one; nobody picks it.

type Rule = { art: string; words: Array<string> };

/** Holidays and events, most specific first, so "baby shower" isn't just a shower */
export const EVENTS: Array<Rule> = [
  {
    art: 'lunar-new-year',
    words: ['lunar new year', 'chinese new year', 'tet', 'seollal'],
  },
  {
    art: 'christmas',
    words: [
      'christmas',
      'xmas',
      'x-mas',
      'noel',
      'santa',
      'stocking',
      'stockings',
      'stocking stuffers',
    ],
  },
  { art: 'new-year', words: ['new year', 'new years', "new year's", 'nye'] },
  { art: 'hanukkah', words: ['hanukkah', 'chanukah', 'hanukah'] },
  { art: 'kwanzaa', words: ['kwanzaa'] },
  {
    art: 'valentines',
    words: [
      'valentine',
      'valentines',
      "valentine's",
      'galentines',
      "galentine's",
    ],
  },
  { art: 'easter', words: ['easter'] },
  {
    art: 'mothers-day',
    words: ["mother's day", 'mothers day', "mom's day", 'moms day'],
  },
  {
    art: 'fathers-day',
    words: ["father's day", 'fathers day', "dad's day", 'dads day'],
  },
  { art: 'halloween', words: ['halloween', 'spooky', 'costume', 'costumes'] },
  { art: 'thanksgiving', words: ['thanksgiving', 'friendsgiving'] },
  { art: 'diwali', words: ['diwali', 'deepavali'] },
  { art: 'eid', words: ['eid', 'ramadan'] },
  { art: 'birthday', words: ['birthday', 'bday', 'b-day', 'turning'] },
  {
    art: 'baby',
    words: ['baby shower', 'baby', 'babies', 'newborn', 'nursery', 'sprinkle'],
  },
  {
    art: 'wedding',
    words: [
      'wedding',
      'bridal',
      'bridal shower',
      'registry',
      'bride',
      'groom',
      'engagement',
      'honeymoon',
    ],
  },
  { art: 'anniversary', words: ['anniversary'] },
  {
    art: 'graduation',
    words: ['graduation', 'grad', 'graduating', 'graduate'],
  },
  {
    art: 'housewarming',
    words: [
      'housewarming',
      'house warming',
      'new home',
      'new house',
      'first apartment',
      'new apartment',
    ],
  },
  { art: 'retirement', words: ['retirement', 'retiring', 'retired'] },
  {
    art: 'back-to-school',
    words: ['back to school', 'school supplies', 'dorm', 'college'],
  },
];

/** The occasion picked when making the list (src/wish/words.ts OCCASIONS) */
const OCCASIONS: Partial<Record<string, string>> = {
  christmas: 'christmas',
  birthday: 'birthday',
  wedding: 'wedding',
  baby: 'baby',
  graduation: 'graduation',
};

/** What a list is about, when it isn't an event */
export const THEMES: Array<Rule> = [
  { art: 'beach', words: ['beach', 'ocean', 'surf', 'pool', 'lake'] },
  {
    art: 'camping',
    words: [
      'camping',
      'camp',
      'hiking',
      'hike',
      'outdoors',
      'outdoor',
      'fishing',
    ],
  },
  // A place named beats a trip in general: "Colorado trip" is the mountains
  {
    art: 'mountains',
    words: ['mountain', 'mountains', 'cabin', 'alps', 'rockies', 'colorado'],
  },
  {
    art: 'city',
    words: ['city', 'nyc', 'new york', 'downtown', 'urban', 'loft'],
  },
  {
    art: 'desert',
    words: ['desert', 'arizona', 'vegas', 'palm springs', 'joshua tree'],
  },
  {
    art: 'travel',
    words: ['travel', 'trip', 'vacation', 'road trip', 'packing'],
  },
  {
    art: 'books',
    words: ['book', 'books', 'reading', 'reads', 'kindle', 'library'],
  },
  {
    art: 'cooking',
    words: ['kitchen', 'cooking', 'baking', 'chef', 'recipes', 'cook'],
  },
  { art: 'coffee', words: ['coffee', 'espresso', 'tea', 'latte'] },
  {
    art: 'garden',
    words: ['garden', 'gardening', 'plants', 'plant', 'flowers'],
  },
  {
    art: 'music',
    words: [
      'music',
      'vinyl',
      'records',
      'record',
      'guitar',
      'piano',
      'concert',
      'band',
    ],
  },
  {
    art: 'games',
    words: [
      'game',
      'games',
      'gaming',
      'gamer',
      'board games',
      'puzzle',
      'puzzles',
      'video games',
    ],
  },
  {
    art: 'sports',
    words: [
      'sports',
      'sport',
      'golf',
      'soccer',
      'football',
      'basketball',
      'baseball',
      'tennis',
      'running',
      'gym',
      'fitness',
      'workout',
      'yoga',
      'bike',
      'cycling',
    ],
  },
  {
    art: 'pets',
    words: ['pet', 'pets', 'dog', 'dogs', 'cat', 'cats', 'puppy', 'kitten'],
  },
  {
    art: 'crafts',
    words: [
      'craft',
      'crafts',
      'crafting',
      'knitting',
      'sewing',
      'yarn',
      'art supplies',
      'painting',
      'drawing',
    ],
  },
  {
    art: 'tech',
    words: [
      'tech',
      'gadget',
      'gadgets',
      'electronics',
      'computer',
      'laptop',
      'headphones',
      'camera',
    ],
  },
  {
    art: 'fashion',
    words: [
      'clothes',
      'clothing',
      'fashion',
      'wardrobe',
      'outfit',
      'outfits',
      'shoes',
      'style',
    ],
  },
  {
    art: 'beauty',
    words: [
      'beauty',
      'makeup',
      'skincare',
      'skin care',
      'self care',
      'self-care',
      'spa',
    ],
  },
  { art: 'kids', words: ['kids', 'kid', 'toys', 'toy', 'toddler', 'lego'] },
  {
    art: 'home',
    words: [
      'home',
      'decor',
      'house',
      'apartment',
      'cozy',
      'bedroom',
      'living room',
    ],
  },
  {
    art: 'night-sky',
    words: ['stars', 'stargazing', 'astronomy', 'telescope', 'space', 'moon'],
  },
  // After the holidays and the occasion, so a "christmas party" is still Christmas
  {
    art: 'confetti',
    words: ['party', 'celebrate', 'celebration', 'congrats'],
  },
  { art: 'gingham', words: ['picnic'] },
  { art: 'winter', words: ['winter', 'snow', 'ski', 'skiing', 'snowboard'] },
  { art: 'spring', words: ['spring'] },
  { art: 'summer', words: ['summer'] },
  { art: 'autumn', words: ['autumn', 'fall'] },
];

/** The season of a YYYY-MM-DD day, in the north */
const seasonOf = (date: string) => {
  const month = Number(date.slice(5, 7));
  if (!month) return null;
  if (month === 12 || month <= 2) return 'winter';
  if (month <= 5) return 'spring';
  if (month <= 8) return 'summer';
  return 'autumn';
};

const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The first rule with a word in text, as a whole word ("tea" isn't in "team"), and the word */
const matching = (rules: Array<Rule>, text: string) => {
  const words = text.toLowerCase().replace(/[’‘]/g, "'");
  for (const rule of rules) {
    const word = rule.words.find((w) =>
      new RegExp(`(^|[^a-z0-9'])${escape(w)}($|[^a-z0-9])`).test(words),
    );
    if (word) return { art: rule.art, word };
  }
  return null;
};

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];

/**
 * The drawn background a list's words pick, and what picked it: the word in its title or
 * description, its occasion, or its date's month. null word for the default.
 */
export const pickArtMatch = (
  list: Pick<WishList, 'title' | 'description' | 'occasion' | 'date'>,
  has: (art: string) => boolean,
): { art: string; word: string | null } | null => {
  const season = list.date ? seasonOf(list.date) : null;
  const occasion = OCCASIONS[list.occasion];
  return (
    [
      matching(EVENTS, list.title),
      occasion ? { art: occasion, word: list.occasion } : null,
      matching(EVENTS, list.description),
      matching(THEMES, list.title),
      matching(THEMES, list.description),
      season
        ? { art: season, word: MONTHS[Number(list.date.slice(5, 7)) - 1] }
        : null,
      { art: 'default', word: null },
    ].find((m) => !!m && has(m.art)) ?? null
  );
};

/**
 * The name of the drawn background a list gets, of those drawn (has says which are). Always
 * one of them, when there's a default.
 */
export const pickArt = (
  list: Pick<WishList, 'title' | 'description' | 'occasion' | 'date'>,
  has: (art: string) => boolean,
): string | null => pickArtMatch(list, has)?.art ?? null;
