import { describe, expect, it } from 'vitest';
import { amazonCartLink, byStore, storeOf } from '../stores';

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

describe('amazonCartLink', () => {
  it("is Amazon's add-to-cart link for one of its products, on its own site", () => {
    expect(amazonCartLink('https://www.amazon.com/dp/B09XS7JWHH')).toBe(
      'https://www.amazon.com/gp/aws/cart/add.html?ASIN.1=B09XS7JWHH&Quantity.1=1',
    );
    expect(amazonCartLink('smile.amazon.co.uk/Book/dp/0143127748/ref=x')).toBe(
      'https://www.amazon.co.uk/gp/aws/cart/add.html?ASIN.1=0143127748&Quantity.1=1',
    );
  });
  it('is nothing for anything else', () => {
    expect(amazonCartLink('https://a.co/d/0aBcDeF')).toBe('');
    expect(amazonCartLink('https://www.amazon.com/s?k=lego')).toBe('');
    expect(amazonCartLink('https://notamazon.com/dp/B09XS7JWHH')).toBe('');
    expect(amazonCartLink('')).toBe('');
  });
});
