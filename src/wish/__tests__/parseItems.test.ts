import { describe, expect, it } from 'vitest';
import { parseItems } from '../parseItems';

const pick = (text: string) =>
  parseItems(text).map(({ name, url, price, note, starred }) => ({
    name,
    url,
    price,
    note,
    starred,
  }));

describe('parseItems', () => {
  it("reads Amazon's share text as one thing, named by its title", () => {
    expect(
      pick(
        'Check out this item on Amazon\n\nSony WH-1000XM5 Headphones\nhttps://a.co/d/0aBcDeF',
      ),
    ).toEqual([
      {
        name: 'Sony WH-1000XM5 Headphones',
        url: 'https://a.co/d/0aBcDeF',
        price: '',
        note: '',
        starred: false,
      },
    ]);
    expect(
      pick('Amazon.com: Rainbow Kite https://a.co/d/0aBcDeF').map((i) => [
        i.name,
        i.url,
      ]),
    ).toEqual([['Rainbow Kite', 'https://a.co/d/0aBcDeF']]);
    expect(
      pick('Check out this deal on Amazon: Kite https://a.co/d/x1')[0].name,
    ).toBe('Kite');
  });

  it('reads one thing per line, dropping bullets and numbers', () => {
    expect(
      parseItems(
        '- cozy socks\n2. a good cookbook\n• concert tickets\n- [ ] lego',
      ).map((i) => i.name),
    ).toEqual(['cozy socks', 'a good cookbook', 'concert tickets', 'lego']);
  });

  it('splits several links on one line into several things', () => {
    expect(
      pick('https://a.com/x https://b.com/y, amazon.com/dp/B0123').map(
        (i) => i.url,
      ),
    ).toEqual(['https://a.com/x', 'https://b.com/y', 'amazon.com/dp/B0123']);
  });

  it('keeps a name with its link, on the same line or the next', () => {
    expect(
      pick(
        'Wool socks - https://rei.com/socks\nBalance bike\nhttps://strider.com/bike',
      ),
    ).toEqual([
      {
        name: 'Wool socks',
        url: 'https://rei.com/socks',
        price: '',
        note: '',
        starred: false,
      },
      {
        name: 'Balance bike',
        url: 'https://strider.com/bike',
        price: '',
        note: '',
        starred: false,
      },
    ]);
  });

  it("doesn't give a name the first of a run of links", () => {
    expect(
      pick('lego set\nhttps://a.com/1\nhttps://b.com/2\nboots').map((i) => [
        i.name,
        i.url,
      ]),
    ).toEqual([
      ['lego set', ''],
      ['', 'https://a.com/1'],
      ['', 'https://b.com/2'],
      ['boots', ''],
    ]);
  });

  it('pulls out prices, notes and must haves', () => {
    expect(
      pick('⭐ Rain boots $45 (size 10, yellow)\nheadphones 120 dollars !!'),
    ).toEqual([
      {
        name: 'Rain boots',
        url: '',
        price: '$45',
        note: 'size 10, yellow',
        starred: true,
      },
      { name: 'headphones', url: '', price: '$120', note: '', starred: true },
    ]);
  });

  it('splits a typed line of commas, but not commas across lines', () => {
    expect(parseItems('socks, a book; tickets').map((i) => i.name)).toEqual([
      'socks',
      'a book',
      'tickets',
    ]);
    expect(parseItems('socks, wool\nbook').map((i) => i.name)).toEqual([
      'socks, wool',
      'book',
    ]);
  });

  it('skips headings and repeated links, and keeps keys unique', () => {
    const items = parseItems(
      'Books:\nhttps://a.com/1\nhttps://a.com/1\nsocks\nsocks',
    );
    expect(items.map((i) => i.url || i.name)).toEqual([
      'https://a.com/1',
      'socks',
      'socks',
    ]);
    expect(new Set(items.map((i) => i.key)).size).toBe(3);
  });

  it('leaves a link closing a parenthesis intact, and drops one it picked up', () => {
    expect(pick('(see https://en.wikipedia.org/wiki/Foo_(bar))')[0].url).toBe(
      'https://en.wikipedia.org/wiki/Foo_(bar)',
    );
    expect(pick('bike (https://a.com/bike).')[0].url).toBe(
      'https://a.com/bike',
    );
  });

  it('reads how many of a thing', () => {
    const counts = (text: string) =>
      parseItems(text).map((i) => [i.name, i.quantity]);
    expect(
      counts(
        'wool socks x3\n2× coffee mugs\nbath towels (qty: 4)\n2x4 lumber\nbook',
      ),
    ).toEqual([
      ['wool socks', 3],
      ['coffee mugs', 2],
      ['bath towels', 4],
      ['2x4 lumber', 1],
      ['book', 1],
    ]);
  });
});

describe('nameFromLink', () => {
  it('reads the words in a link, skipping ids', async () => {
    const { nameFromLink } = await import('../AddThings');
    expect(
      nameFromLink(
        'https://www.rei.com/product/220359/rei-co-op-flash-22-pack',
      ),
    ).toBe('rei co op flash 22 pack');
    expect(
      nameFromLink(
        'https://www.patagonia.com/product/mens-better-sweater-fleece-jacket/25528.html',
      ),
    ).toBe('mens better sweater fleece jacket');
    expect(
      nameFromLink(
        'https://www.costco.com/apple-airpods-pro-2-wireless-earbuds.product.4000118614.html',
      ),
    ).toBe('apple airpods pro 2 wireless earbuds');
    expect(
      nameFromLink(
        'https://www.bestbuy.com/site/apple-airpods-pro-white/6394628.p?skuId=6394628',
      ),
    ).toBe('apple airpods pro white');
    expect(
      nameFromLink('https://www.sephora.com/product/lip-sleeping-mask-P420652'),
    ).toBe('lip sleeping mask');
    expect(
      nameFromLink(
        'https://www.dyson.com/vacuum-cleaners/cordless/v15/detect-yellow',
      ),
    ).toBe('detect yellow');
    expect(nameFromLink('amazon.com/dp/B0123ABC')).toBe('');
  });
});
