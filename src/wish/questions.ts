// Optional questions a thing's kind brings up, for the list's runners to answer when
// they add or change it: a sweater's size, a game's console, a ring's size. Givers only
// ever see the answers, as little tags on the thing; an unanswered question shows nothing.
// The kinds come from the server (categories.go); the answers are stored by key
// (lists.go ItemInput.Details), so a question's key never changes once it's out.
import type { Category } from './types';

export type Question = {
  /** What it's stored as: lowercase, a-z 0-9 _ */
  key: string;
  /** What the list's runner is asked, as a label in the sheet */
  ask: string;
  /** The same, asked as a question one at a time (AnswerQuestions); "what {ask}?" if not */
  prompt?: string;
  /** Answers to tap; anything else can still be typed */
  choices?: Array<string>;
  /** The typing box's hint */
  placeholder?: string;
  /** Only the choices: no typing box for anything else */
  only?: boolean;
  /** How an answer shows to givers */
  tag: (answer: string) => string;
};

const same = (answer: string) => answer;

const SIZE: Question = {
  key: 'size',
  ask: 'size',
  choices: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
  placeholder: 'or e.g. 32x30, 10',
  tag: (a) => `size ${a}`,
};
const COLOR: Question = {
  key: 'color',
  ask: 'color',
  prompt: 'any color in mind?',
  placeholder: 'e.g. navy, the green one',
  tag: same,
};
/** Asked last, and only of a thing with a link: without one there's no "this" to be exact about */
const EXACT: Question = {
  key: 'exact',
  ask: 'this one, or something like it?',
  choices: ['exactly this', 'anything like it'],
  only: true,
  tag: same,
};

const BY_CATEGORY: Record<Category, Array<Question>> = {
  clothing: [
    SIZE,
    {
      key: 'fit',
      ask: 'fit',
      prompt: 'what fit do they like?',
      choices: ['fitted', 'regular', 'relaxed', 'oversized'],
      only: true,
      tag: (a) => `${a} fit`,
    },
    COLOR,
  ],
  shoes: [
    {
      key: 'shoe_size',
      ask: 'shoe size',
      placeholder: 'e.g. 9.5 US, 42 EU',
      tag: (a) => `size ${a}`,
    },
    {
      key: 'width',
      ask: 'width',
      choices: ['narrow', 'regular', 'wide'],
      only: true,
      tag: (a) => `${a} width`,
    },
    COLOR,
  ],
  bags: [COLOR],
  jewelry: [
    {
      key: 'ring_size',
      ask: 'ring size (for a ring)',
      prompt: "if it's a ring, what size?",
      placeholder: 'e.g. 7',
      tag: (a) => `ring size ${a}`,
    },
    {
      key: 'metal',
      ask: 'metal',
      prompt: 'gold, silver, or rose gold?',
      choices: ['gold', 'silver', 'rose gold'],
      tag: same,
    },
  ],
  beauty: [
    {
      key: 'shade',
      ask: 'shade',
      placeholder: 'e.g. 220 Natural Beige',
      tag: (a) => `shade ${a}`,
    },
    {
      key: 'scent',
      ask: 'scent',
      prompt: 'which scent?',
      placeholder: 'e.g. unscented, vanilla',
      tag: same,
    },
  ],
  tech: [
    {
      key: 'works_with',
      ask: 'has to work with',
      prompt: 'what does it have to work with?',
      placeholder: 'e.g. iPhone 15, USB-C, Mac',
      tag: (a) => `for ${a}`,
    },
    {
      key: 'model',
      ask: 'model or size',
      prompt: 'which model or size?',
      placeholder: 'e.g. 256 GB, 2nd gen',
      tag: same,
    },
    COLOR,
  ],
  gaming: [
    {
      key: 'platform',
      ask: 'console',
      prompt: 'which console?',
      choices: ['Switch', 'Switch 2', 'PS5', 'Xbox', 'PC'],
      tag: (a) => `for ${a}`,
    },
    {
      key: 'format',
      ask: 'physical or digital',
      prompt: 'physical or digital?',
      choices: ['physical', 'digital'],
      only: true,
      tag: (a) => `${a} copy`,
    },
  ],
  toys: [
    {
      key: 'ages',
      ask: "who it's for",
      prompt: "who's it for?",
      placeholder: 'e.g. age 4, a 10-year-old',
      tag: (a) => `for ${a}`,
    },
  ],
  books: [
    {
      key: 'format',
      ask: 'format',
      prompt: 'which format?',
      choices: ['hardcover', 'paperback', 'e-book', 'audiobook'],
      tag: same,
    },
  ],
  music: [
    {
      key: 'format',
      ask: 'format',
      prompt: 'which format?',
      choices: ['vinyl', 'CD', 'digital'],
      tag: same,
    },
  ],
  home: [
    {
      key: 'dimensions',
      ask: 'size',
      choices: ['twin', 'full', 'queen', 'king'],
      placeholder: 'or e.g. 5x7 ft, 16x20 in',
      tag: same,
    },
    COLOR,
  ],
  kitchen: [COLOR],
  sports: [SIZE, COLOR],
  crafts: [COLOR],
  tools: [
    {
      key: 'battery',
      ask: 'battery system',
      prompt: 'which battery system do they use?',
      choices: ['DeWalt 20V', 'Milwaukee M18', 'Ryobi ONE+', 'Makita 18V'],
      tag: same,
    },
  ],
  baby: [
    {
      key: 'baby_size',
      ask: 'size',
      choices: ['newborn', '0–3m', '3–6m', '6–12m', '12–18m', '18–24m', '2T'],
      tag: (a) => `size ${a}`,
    },
  ],
  pets: [
    {
      key: 'pet',
      ask: "who it's for",
      prompt: "who's it for?",
      placeholder: 'e.g. a 60 lb lab, a kitten',
      tag: (a) => `for ${a}`,
    },
  ],
  food: [
    {
      key: 'dietary',
      ask: 'allergies or diet',
      prompt: 'any allergies or diet to know about?',
      placeholder: 'e.g. no nuts, vegan',
      tag: same,
    },
    {
      key: 'flavor',
      ask: 'flavor',
      prompt: 'which flavor?',
      placeholder: 'e.g. dark, extra spicy',
      tag: same,
    },
  ],
  experience: [
    {
      key: 'when',
      ask: 'when they can go',
      prompt: 'when can they go?',
      placeholder: 'e.g. weekends, after March',
      tag: same,
    },
  ],
  giftcard: [
    {
      key: 'amount',
      ask: 'amount',
      prompt: 'how much?',
      choices: ['$25', '$50', '$100'],
      tag: same,
    },
  ],
  other: [COLOR],
};

/** A question as asked one at a time */
export const promptOf = (q: Question) =>
  q.prompt ?? (q.ask.endsWith('?') ? q.ask : `what ${q.ask}?`);

/** The questions a kind of thing asks, its own first; a linked one also asks if it's exactly that */
export const questionsFor = (
  category: Category,
  linked: boolean,
): Array<Question> => [
  ...(category in BY_CATEGORY ? BY_CATEGORY[category] : BY_CATEGORY.other),
  ...(linked ? [EXACT] : []),
];

/** Every question there is, by key, for answers a thing has from when it was another kind */
const BY_KEY = new Map<string, Question>(
  Object.values(BY_CATEGORY)
    .flat()
    .concat(EXACT)
    .map((q) => [q.key, q]),
);

/**
 * A thing's answers as givers see them: its kind's questions' answers in their order,
 * then any it kept from being another kind ("works with" on what's now a book)
 */
export const detailTags = (
  details: Partial<Record<string, string>>,
  category: Category,
): Array<string> => {
  // Its own kind's question first: books and games both ask a "format"
  const own = new Map(questionsFor(category, true).map((q) => [q.key, q]));
  const keys = [...own.keys()];
  for (const key of Object.keys(details)) {
    if (!own.has(key)) keys.push(key);
  }
  return keys.flatMap((key) => {
    const answer = details[key]?.trim();
    if (!answer) return [];
    const q = own.get(key) ?? BY_KEY.get(key);
    return [q ? q.tag(answer) : answer];
  });
};

/**
 * A thing's answers with what each one answers, for the thing opened up: "size" and "M",
 * in the same order as its tags. A kept answer with no question left just has no label.
 */
export const detailAnswers = (
  details: Partial<Record<string, string>>,
  category: Category,
): Array<{ key: string; ask: string; answer: string }> => {
  const own = new Map(questionsFor(category, true).map((q) => [q.key, q]));
  const keys = [...own.keys()];
  for (const key of Object.keys(details)) {
    if (!own.has(key)) keys.push(key);
  }
  return keys.flatMap((key) => {
    const answer = details[key]?.trim();
    if (!answer) return [];
    const q = own.get(key) ?? BY_KEY.get(key);
    return [{ key, ask: q?.ask ?? '', answer }];
  });
};

/** The questions a thing's runner hasn't answered or skipped yet */
export const openQuestions = (item: {
  category: Category;
  url: string;
  details: Partial<Record<string, string>>;
}): Array<Question> =>
  questionsFor(item.category, item.url.trim() !== '').filter(
    (q) => item.details[q.key] === undefined,
  );
