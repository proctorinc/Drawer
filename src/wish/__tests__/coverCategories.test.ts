import { describe, expect, it } from 'vitest';
import { ART_NAMES } from '../covers/art';
import { ART_CATEGORIES } from '../covers/categories';
import { EVENTS, THEMES } from '../covers/pick';

describe('ART_CATEGORIES', () => {
  const sorted = ART_CATEGORIES.flatMap((c) => c.art);

  it('puts every drawing in exactly one group', () => {
    expect([...sorted].sort()).toEqual([...ART_NAMES].sort());
    expect(new Set(sorted).size).toBe(sorted.length);
  });

  it('has enough in each group to fill its card', () => {
    for (const category of ART_CATEGORIES)
      expect(category.art.length, category.id).toBeGreaterThanOrEqual(4);
  });

  it('can show whatever a list picks by its words', () => {
    for (const rule of [...EVENTS, ...THEMES])
      expect(sorted, rule.art).toContain(rule.art);
  });
});
