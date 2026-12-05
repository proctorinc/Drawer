import { describe, expect, it } from 'vitest';
import { byStore, storeOf } from '../stores';

describe('storeOf', () => {
  it('names the shops it knows, by any of their links', () => {
    expect(storeOf('https://www.amazon.com/dp/B0ABC').name).toBe('Amazon');
    expect(storeOf('https://a.co/d/0aBcDeF').name).toBe('Amazon');
    expect(storeOf('https://smile.amazon.co.uk/dp/B0ABC').name).toBe('Amazon');
    expect(storeOf('https://www.target.com/p/thing/-/A-1').name).toBe('Target');
    expect(storeOf('https://shop.lululemon.com/p/x').name).toBe('Lululemon');
    expect(storeOf('bestbuy.com/site/x').name).toBe('Best Buy');
  });

  it("goes by the site's domain for the rest", () => {
    expect(storeOf('https://shop.tinyshop.co.uk/x')).toMatchObject({
      key: 'tinyshop.co.uk',
      name: 'tinyshop.co.uk',
    });
    expect(storeOf('https://www.example.com/a').key).toBe('example.com');
  });

  it('puts things without a link in their own group, last', () => {
    expect(storeOf('').key).toBe('');
    const groups = byStore([
      { url: '' },
      { url: 'https://etsy.com/a' },
      { url: 'https://amazon.com/a' },
      { url: 'https://amzn.to/b' },
    ]);
    expect(groups.map((g) => [g.store.name, g.items.length])).toEqual([
      ['Amazon', 2],
      ['Etsy', 1],
      ['no link', 1],
    ]);
  });
});
