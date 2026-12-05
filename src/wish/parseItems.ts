// Turns whatever someone typed or pasted into the things on it: one per line, each link its
// own thing, "1." and "•" and "- [ ]" dropped, a price or "(size M)" pulled out, a ⭐ or
// "must have" starring it, an "x2" or "qty 3" asking for more than one. A name on one line and its link on the next are one thing.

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
};

const BULLET =
  /^\s*(?:(?:[-*•·▪◦‣–—>]+|\d{1,3}[.)\]:]|[a-z][.)]|\[[ xX✓]?\]|[☐☑✓✔✅]|#{1,6})\s+)+/u;

// Links with their scheme, or "amazon.com/…" and "www.etsy.com…" without
const LINK =
  /\bhttps?:\/\/[^\s<>"'`]+|\b(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|co|uk|ca|au|de|fr|io|shop|store|us|me|ly|gl|to|it|es|nl|jp)(?:\.[a-z]{2})?\/[^\s<>"'`]*/gi;

const PRICE =
  /(?:^|\s|\()((?:US)?[$€£¥]\s?\d[\d,]*(?:\.\d{1,2})?|\d[\d,]*(?:\.\d{1,2})?\s?(?:dollars|usd|bucks))(?=$|[\s),;])/i;

// "x2", "×3", "2x", "qty: 4": a count standing on its own, so "2x4 lumber" keeps its name
const QUANTITY =
  /(?:^|\s|\()(?:[x×]\s?(\d{1,2})|(\d{1,2})\s?[x×]|qty:?\s*(\d{1,2}))(?=$|[\s),;])/i;

const STAR =
  /(?:⭐️?|🌟|★|\*\*\*?|!!+|\(must[- ]?have\)|\bmust[- ]?have\b:?|\(top pick\))/giu;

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
    price = priceMatch[1].replace(/\s+/g, '');
    if (/dollars|usd|bucks/i.test(price))
      price = `$${price.replace(/[^\d.,]/g, '')}`;
    text = text.replace(priceMatch[1], ' ');
  }

  // A last "(size 10, blue)" is a note
  let note = '';
  const noteMatch = /\(([^()]{1,120})\)\s*$/.exec(text.trim());
  if (noteMatch) {
    note = noteMatch[1].trim();
    text = text.trim().slice(0, -noteMatch[0].length);
  }

  return {
    name: tidyName(text).slice(0, 120),
    url: '',
    price,
    note,
    starred,
    quantity,
    links,
  };
};

/** A heading in a pasted list ("Books:", "## Kitchen"), not a thing */
const isHeading = (raw: string, line: Line) =>
  line.links.length === 0 &&
  (/:\s*$/.test(raw.trim()) || /^\s*#{1,6}\s/.test(raw)) &&
  !line.price;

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
    if (isHeading(raw, line)) {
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
