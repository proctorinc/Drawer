import { describe, expect, it } from 'vitest';
import { EVENTS, THEMES, pickArt } from '../covers/pick';

const all = () => true;
const list = (
  title: string,
  rest: { description?: string; occasion?: string; date?: string } = {},
) => ({
  title,
  description: rest.description ?? '',
  occasion: rest.occasion ?? 'anything',
  date: rest.date ?? '',
});

describe('pickArt', () => {
  it('takes an event in the title over the occasion', () => {
    expect(
      pickArt(list('Hanukkah gifts', { occasion: 'christmas' }), all),
    ).toBe('hanukkah');
    expect(pickArt(list("Ava's 1st birthday", { occasion: 'baby' }), all)).toBe(
      'birthday',
    );
  });

  it('falls back to the occasion', () => {
    expect(pickArt(list('Robin', { occasion: 'birthday' }), all)).toBe(
      'birthday',
    );
    expect(pickArt(list('Stuff', { occasion: 'christmas' }), all)).toBe(
      'christmas',
    );
  });

  it('reads curly quotes and longer phrases first', () => {
    expect(pickArt(list('Mom’s Day picks'), all)).toBe('mothers-day');
    expect(pickArt(list('Lunar New Year'), all)).toBe('lunar-new-year');
    expect(pickArt(list('Baby shower registry'), all)).toBe('baby');
  });

  it('finds a theme in the words, only as whole words', () => {
    expect(pickArt(list('Books I want'), all)).toBe('books');
    expect(
      pickArt(list('Ideas', { description: 'mostly beach stuff' }), all),
    ).toBe('beach');
    // "tea" isn't in "team"
    expect(pickArt(list('Team gifts'), all)).toBe('default');
  });

  it("uses the date's season, then the default", () => {
    expect(pickArt(list('Misc', { date: '2027-01-10' }), all)).toBe('winter');
    expect(pickArt(list('Misc', { date: '2027-07-04' }), all)).toBe('summer');
    expect(pickArt(list('Misc'), all)).toBe('default');
  });

  it('skips art that isnt drawn yet', () => {
    const drawn = new Set(['winter', 'default']);
    expect(
      pickArt(list('Diwali', { date: '2026-12-01' }), (a) => drawn.has(a)),
    ).toBe('winter');
    expect(pickArt(list('Diwali'), () => false)).toBeNull();
  });

  it('names no art twice', () => {
    const names = [...EVENTS, ...THEMES].map((r) => r.art);
    expect(new Set(names).size).toBe(names.length);
  });
});
