// Turns whatever someone typed or pasted into the things on it, as a list written the way
// people write them ("1. Cozy slippers - size 8, something warm (Ugg or similar)"): one
// per line, each link its own thing, "1." and "•" and "- [ ]" dropped. Each line is read
// into a name and a few words about it (after a " - ", a ":", a "," or in brackets), how
// many ("x2", "qty 3", "2 bath towels", "three pairs of socks"), a price ("$45", "around
// $50", "$20-30"), a star ("⭐", "must have", "would love this", "!!"), and the answers a
// giver would ask about: its size, its color, and whether it has to be that very one. A
// name on one line and its link on the next are one thing.

export type ParsedItem = {
  /** Stable while the text around it changes, so what's been looked up stays put */
  key: string;
  name: string;
  url: string;
  price: string;
  note: string;
  starred: boolean;
  /** How many: "socks x3", "2× mugs", "qty 2"; 1 otherwise */
  quantity: number;
  /** Answers to its questions read off the line (questions.ts keys): size, color, exact */
  details: Partial<Record<string, string>>;
};

const BULLET =
  /^\s*(?:(?:[-*•·▪◦‣–—>]+|\d{1,3}[.)\]:]|[a-z][.)]|\[[ xX✓]?\]|[☐☑✓✔✅]|#{1,6})\s+)+/u;

// Links with their scheme, or "amazon.com/…" and "www.etsy.com…" without
const LINK =
  /\bhttps?:\/\/[^\s<>"'`]+|\b(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|co|uk|ca|au|de|fr|io|shop|store|us|me|ly|gl|to|it|es|nl|jp)(?:\.[a-z]{2})?\/[^\s<>"'`]*/gi;

const AMOUNT = String.raw`\d[\d,]*(?:\.\d{1,2})?`;
const MONEY = String.raw`(?:US)?[$€£¥]\s?${AMOUNT}|${AMOUNT}\s?(?:dollars|usd|bucks|\$)`;
// "$45", "120 dollars", "50$", and the way people hedge one: "around $50", "~$30",
// "under $100", "$20-30", "$20 to $30", "$40ish"
const PRICE = new RegExp(
  String.raw`(?:^|\s|\()((?:(?:around|about|approx\.?|approximately|roughly|under|less than|up to|max|budget:?|~)\s*)?(?:${MONEY})(?:\s?(?:-|–|to)\s?(?:${MONEY}|${AMOUNT}))?(?:\s?-?ish)?)(?=$|[\s),;.!])`,
  'i',
);

/** A price as it's shown: "$50", "~$50", "under $100", "$20–30" */
const tidyPrice = (said: string) => {
  let hedge = '';
  let rest = said.trim().replace(/\s+/g, ' ');
  const lead =
    /^(around|about|approx\.?|approximately|roughly|under|less than|up to|max|budget:?|~)\s*/i.exec(
      rest,
    );
  if (lead) {
    hedge = /under|less than|up to|max/i.test(lead[1])
      ? 'under '
      : /budget/i.test(lead[1])
        ? ''
        : '~';
    rest = rest.slice(lead[0].length);
  }
  if (/-?ish$/i.test(rest)) {
    hedge ||= '~';
    rest = rest.replace(/\s?-?ish$/i, '');
  }
  const money = (m: string) => {
    const sign = /[€£¥]/.exec(m)?.[0] ?? '$';
    return `${sign}${m.replace(/[^\d.,]/g, '')}`;
  };
  const [from, to] = rest.split(/\s?(?:-|–|to)\s?/i);
  const price = to
    ? `${money(from)}–${to.replace(/[^\d.,]/g, '')}`
    : money(from);
  return `${hedge}${price}`;
};

// "x2", "×3", "2x", "qty: 4": a count standing on its own, so "2x4 lumber" keeps its name
const QUANTITY =
  /(?:^|\s|\()(?:[x×]\s?(\d{1,2})|(\d{1,2})\s?[x×]|qty:?\s*(\d{1,2}))(?=$|[\s),;])/i;

const STAR =
  /(?:⭐️?|🌟|★|\*\*\*?|!!+|\(must[- ]?have\)|\bmust[- ]?have\b:?|\(top pick\))/giu;

// Said with feeling: "would LOVE this", "really want one", "top priority", "#1"
const LOVED =
  /\(?\b(?:(?:i'?d|i would|would|i)\s+(?:really\s+|so\s+)?love(?:\s+(?:this|it|one|these|them))?(?:\s+so much)?|(?:i\s+)?(?:really\s+)+(?:want|need)(?:\s+(?:this|it|one|these|them))?|top (?:priority|choice)|most wanted|(?:my\s+)?#1(?:\s+(?:pick|want|wish|choice))?)\b[!.]*\)?/giu;

// Asking nicely is just asking
const PLEASE = /\b(?:please|pls|plz|if possible)\b[!.]*/gi;

// ---- counts said in words ----

const NUMBER_WORDS: Record<string, number> = {
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  'a couple': 2,
  'a couple of': 2,
};

// "2 bath towels", "three pairs of socks", "a couple of candles" at the start of a line
const LEADING_COUNT =
  /^(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|a couple(?: of)?)\s+(?:(?:pairs?) of\s+)?/i;

/**
 * How many a line starts with, and the line without it. A number word always counts; a
 * figure only before something plural that isn't a title: "2 bath towels", not "3 Body
 * Problem" or "1984"
 */
const leadingCount = (text: string): [number, string] => {
  const m = LEADING_COUNT.exec(text);
  if (!m) return [1, text];
  const rest = text.slice(m[0].length);
  const said = m[1].toLowerCase();
  let n = NUMBER_WORDS[said] ?? Number(said);
  if (/^\d/.test(said)) {
    const words = rest.split(/[\s,;(]/).filter(Boolean);
    const plural =
      /[a-z]s$/i.test(words.at(-1) ?? '') || /\bpairs? of\b/i.test(m[0]);
    // A title: its words start with capitals ("7 Wonders Duel")
    const title = words.length > 0 && words.every((w) => /^[A-Z0-9]/.test(w));
    if (!plural || title || n < 2 || n > 20) n = 1;
  }
  if (n <= 1) return [1, text];
  return [n, rest];
};

// ---- what a giver would ask: its size, its color, that very one or not ----

const SIZE_WORDS: Record<string, string> = {
  'extra small': 'XS',
  'x-small': 'XS',
  xs: 'XS',
  small: 'S',
  s: 'S',
  medium: 'M',
  m: 'M',
  large: 'L',
  l: 'L',
  'extra large': 'XL',
  'x-large': 'XL',
  xl: 'XL',
  xxl: 'XXL',
  '2xl': 'XXL',
};
const SIZE_WORD = String.raw`extra small|x-small|extra large|x-large|xxl|2xl|xl|xs|small|medium|large|[sml]`;
// "size 10", "sz M", "size: large", "32x30", "10.5 wide", "a medium"
const SIZE = new RegExp(
  String.raw`\b(?:(?:size|sz)\.?:?\s*(${SIZE_WORD}|\d{1,2}(?:\.5)?(?:\s?(?:w|wide|us|uk|eu))?|\d{2}\s?x\s?\d{2})|(?:in\s+)?(?:a\s+)?(${SIZE_WORD.replace('|[sml]', '')})(?=\s+(?:please|if|or|$)|$))\b`,
  'i',
);
const sizeOf = (said: string) => SIZE_WORDS[said.toLowerCase()] ?? said.trim();
// Whose sizes, said with it: "in women's 9", "men's L", "kids 6"
const CUT_SIZE = new RegExp(
  String.raw`\b(?:in\s+)?((?:women|men|kid|girl|boy)'?s?|youth|toddler)\s+(?:size\s+)?(\d{1,2}(?:\.5)?|${SIZE_WORD})\b`,
  'i',
);
/** A size and the words it was said in, or null */
const findSize = (text: string): [string, string] | null => {
  const cut = CUT_SIZE.exec(text);
  if (cut) return [`${cut[1].toLowerCase()} ${sizeOf(cut[2])}`, cut[0]];
  const size = SIZE.exec(text);
  // One group or the other matched: "size 10" or a lone "medium"
  if (!size) return null;
  const said = size.slice(1).find(Boolean);
  return said ? [sizeOf(said), size[0]] : null;
};

const COLORS = String.raw`red|orange|yellow|green|blue|navy|purple|pink|black|white|gr[ae]y|brown|beige|tan|cream|ivory|gold|silver|rose gold|teal|turquoise|maroon|burgundy|olive|sage|mint|lavender|lilac|coral|charcoal|khaki|denim|neutral|clear`;
const A_COLOR = String.raw`(?:(?:light|dark|pale|bright|deep|navy|forest|baby|hot|dusty)\s+)?(?:${COLORS})`;
const COLOR_RUN = String.raw`${A_COLOR}(?:\s*(?:,|\/|or|and)\s*${A_COLOR})*`;
// A few words that are only a color: "blue", "navy or grey", "in black", "the green one"
const ONLY_COLOR = new RegExp(
  String.raw`^(?:in\s+|colou?r:?\s*|the\s+)*(${COLOR_RUN})(?:\s+(?:one|colou?r|please))?$`,
  'i',
);
// A name that ends with its color: "dutch oven in blue"
const ENDS_IN_COLOR = new RegExp(
  String.raw`\s+in\s+(?:the\s+)?(${COLOR_RUN})$`,
  'i',
);

const LIKE_IT =
  /\b(?:or (?:something )?similar|or (?:something )?like (?:it|this|that)|something (?:like|similar to) (?:it|this|that)|or (?:an )?equivalent|any (?:brand|kind|type|style|version|one)(?: (?:is fine|works|is ok))?|(?:doesn'?t|does not|don'?t) have to be (?:this|that|the) (?:exact )?(?:one|brand))\b/i;
const THAT_ONE =
  /\b(?:this exact one|exactly this(?: one)?|the exact one|this one exactly|(?:must|has to) be this one|only this one)\b/i;

/**
 * Its answers read off what's said about it: size, color, and whether it must be that
 * one. Gives back what's left, for its note.
 */
const readDetails = (
  said: Array<string>,
  details: Partial<Record<string, string>>,
): Array<string> =>
  said.flatMap((part) => {
    let rest = part;
    // "or similar" says it needn't be that one; "Ugg or similar" keeps the hint in the note
    const like = LIKE_IT.exec(rest);
    if (like) {
      details.exact ??= 'anything like it';
      if (!tidyName(rest.replace(like[0], ' '))) rest = '';
    }
    const exactly = THAT_ONE.exec(rest);
    if (exactly) {
      details.exact ??= 'exactly this';
      rest = rest.replace(exactly[0], ' ');
    }
    const size = findSize(rest);
    if (size) {
      details.size ??= size[0];
      rest = rest.replace(size[1], ' ');
    }
    rest = tidyName(rest);
    const color = ONLY_COLOR.exec(rest);
    if (color) {
      details.color ??= color[1].toLowerCase();
      return [];
    }
    return rest ? [rest] : [];
  });

// Where a name gives way to what's said about it: " - ", " — ", ": ", ", "
const SAYS = /\s+[-–—]+\s+|\s*[–—]\s*|:\s+|,\s+|;\s+|\s+because\s+/;

// What an app's share button wraps around a link: Amazon's "Check out this item on
// Amazon" line, and the "Amazon.com: " its titles start with
const SHARE_WORDS =
  /^(?:(?:check (?:this|it) out|check out this(?: \w+)?|look what i found|i found this)\b[^\n]*?\b(?:on|at) amazon\b[\s:!.]*|amazon(?:\.[a-z.]+)?\s*:\s*)/i;

/** Trailing ")", "." or "," a link picked up from the sentence around it */
const trimLink = (link: string) => {
  let l = link.replace(/[.,;:!?'"]+$/, '');
  // A ")" closes the link only if the link opened one
  while (
    l.endsWith(')') &&
    (l.match(/\(/g)?.length ?? 0) < (l.match(/\)/g)?.length ?? 0)
  )
    l = l.slice(0, -1);
  return l;
};

/** What's left of a name once its link, price and markers are out: no dangling " - " */
const tidyName = (name: string) =>
  name
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—:|,;·•>]+|[\s\-–—:|,;·•(]+$/g, '')
    .replace(/\(\s*\)/g, '')
    .trim();

type Line = Omit<ParsedItem, 'key'> & { links: Array<string> };

const readLine = (raw: string): Line | null => {
  let text = raw.replace(BULLET, '').trim();
  if (!text) return null;

  const links = [...text.matchAll(LINK)].map((m) => trimLink(m[0]));
  for (const link of links) text = text.replace(link, ' ');
  text = text.trim().replace(SHARE_WORDS, '');

  let starred = false;
  text = text.replace(STAR, () => {
    starred = true;
    return ' ';
  });
  text = text.replace(LOVED, () => {
    starred = true;
    return ' ';
  });
  text = text.replace(PLEASE, ' ');

  let quantity = 1;
  const quantityMatch = QUANTITY.exec(text);
  if (quantityMatch) {
    const n = Number(quantityMatch[1] || quantityMatch[2] || quantityMatch[3]);
    if (n >= 1) quantity = n;
    text = text.replace(quantityMatch[0].replace(/^[\s(]/, ''), ' ');
  }

  let price = '';
  const priceMatch = PRICE.exec(text);
  if (priceMatch) {
    price = tidyPrice(priceMatch[1]);
    text = text.replace(priceMatch[1], ' ');
  }
  text = text.replace(/\s+/g, ' ').trim();

  // What's in brackets at the end is said about it: "(size 10, yellow)", "(2)"
  const said: Array<string> = [];
  for (;;) {
    const m = /\(([^()]{1,120})\)\s*[.!]*$/.exec(text);
    if (!m) break;
    const inside = m[1].trim();
    if (/^\d{1,2}$/.test(inside) && quantity === 1)
      quantity = Number(inside) || 1;
    else said.unshift(inside);
    text = text.slice(0, -m[0].length).trim();
  }

  // The name, then what's said about it after a " - ", ":" or ","
  const split = SAYS.exec(text);
  // A label first ("Jake: lego set") isn't a name with words about it
  const label =
    split?.[0].trim() === ':' &&
    /^[A-Z][\w'’]*$/.test(text.slice(0, split.index));
  if (split && label) {
    // Who it's for, then: "for Jake"
    said.push(`for ${text.slice(0, split.index)}`);
    text = text.slice(split.index + split[0].length);
  } else if (split && split.index > 0) {
    said.unshift(text.slice(split.index + split[0].length));
    text = text.slice(0, split.index);
  }
  if (quantity === 1) [quantity, text] = leadingCount(text.trim());

  // Its answers, from what's said about it and from the name ("size M hoodie", "dutch oven
  // in blue", "boots or similar")
  const details: Partial<Record<string, string>> = {};
  const notes = readDetails(
    said.flatMap((p) => p.split(/,\s+|;\s+/)),
    details,
  );
  const like = LIKE_IT.exec(text) ?? THAT_ONE.exec(text);
  if (like) {
    readDetails([like[0]], details);
    text = text.replace(like[0], ' ');
  }
  // A size in the name only when it says so ("size M hoodie", "boots in women's 9")
  const size =
    (/\b(?:size|sz)\b/i.test(text) || CUT_SIZE.test(text)) && findSize(text);
  if (size) {
    details.size ??= size[0];
    text = text.replace(size[1], ' ');
  }
  const color = ENDS_IN_COLOR.exec(text.trim());
  if (color) {
    details.color ??= color[1].toLowerCase();
    text = text.trim().slice(0, -color[0].length);
  }

  let name = tidyName(text).replace(/[!?.]+$/, '');
  let note = notes.join(', ');
  // Nothing left for a name but words about it: those are its name
  if (!name && note) [name, note] = [note, ''];

  return {
    name: name.slice(0, 120),
    url: '',
    price,
    note: note.slice(0, 300),
    starred,
    quantity,
    details,
    links,
  };
};

/**
 * A heading in a pasted list ("Books:", "## Kitchen"), not a thing; or, first, the list's
 * own title ("Mom's Christmas list 🎄", "My wishlist")
 */
const isHeading = (raw: string, line: Line, first: boolean) =>
  line.links.length === 0 &&
  !line.price &&
  (/:\s*$/.test(raw.trim()) ||
    /^\s*#{1,6}\s/.test(raw) ||
    (first && /\b(?:wish\s?list|list|registry)\b/i.test(line.name)));

const keyFor = (item: Omit<ParsedItem, 'key'>) =>
  (item.url || item.name).trim().toLowerCase();

export const parseItems = (text: string): Array<ParsedItem> => {
  const rawLines = text.split(/\r?\n/);
  // One line with commas and no links is a quick list typed out: "socks, a book, tickets"
  const lines =
    rawLines.filter((l) => l.trim()).length === 1 &&
    !new RegExp(LINK.source, 'i').test(text) &&
    /[,;]/.test(text)
      ? text.split(/[,;]/)
      : rawLines;

  const out: Array<Omit<ParsedItem, 'key'>> = [];
  // The last thing was a name with no link: a link alone on the next line is its link
  let waitingForLink: Omit<ParsedItem, 'key'> | null = null;
  /** A line that's one link and nothing else */
  const loneLink = (raw: string | undefined) => {
    const line = raw === undefined ? null : readLine(raw);
    return !!line && line.links.length === 1 && !line.name && !line.note;
  };
  const nonBlank = lines.filter((l) => l.trim());
  for (const [i, raw] of nonBlank.entries()) {
    const line = readLine(raw);
    if (!line) continue;
    if (isHeading(raw, line, i === 0 && nonBlank.length > 1)) {
      waitingForLink = null;
      continue;
    }
    const { links, ...item } = line;
    if (links.length === 0) {
      if (!item.name) continue;
      out.push(item);
      waitingForLink = out[out.length - 1];
    } else if (links.length === 1) {
      // Only a link on its own joins the name above it: a run of links is a run of things
      const runOfLinks = loneLink(nonBlank[i - 1]) || loneLink(nonBlank[i + 1]);
      if (waitingForLink && !item.name && !item.note && !runOfLinks) {
        waitingForLink.url = links[0];
        waitingForLink.price ||= item.price;
        waitingForLink.starred ||= item.starred;
      } else {
        out.push({ ...item, url: links[0] });
      }
      waitingForLink = null;
    } else {
      // Several links on a line are several things; their pages name them
      for (const url of links)
        out.push({
          name: '',
          url,
          price: '',
          note: '',
          starred: item.starred,
          quantity: 1,
          details: {},
        });
      waitingForLink = null;
    }
  }

  // The same link (or name) twice is one thing; keys stay unique either way
  const seen = new Map<string, number>();
  const items: Array<ParsedItem> = [];
  for (const item of out) {
    const base = keyFor(item);
    if (item.url && seen.has(base)) continue;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    items.push({ ...item, key: n ? `${base}#${n}` : base });
  }
  return items;
};
