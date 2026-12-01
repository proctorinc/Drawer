import { describe, expect, it } from 'vitest';
import { firstFew, ranks } from '../players';
import { time } from './players';

describe('ranks', () => {
  it('counts up through times in order', () => {
    expect(ranks([time('a', 30), time('b', 45), time('c', 60)])).toEqual([
      1, 2, 3,
    ]);
  });

  it('shares a place on a tie and skips past it', () => {
    expect(
      ranks([time('a', 30), time('b', 45), time('c', 45), time('d', 50)]),
    ).toEqual([1, 2, 2, 4]);
  });

  it("doesn't tie a solve with help to the same time without", () => {
    expect(ranks([time('a', 45), time('b', 45, true)])).toEqual([1, 2]);
  });
});

describe('firstFew', () => {
  it('shows the first few and counts the rest', () => {
    expect(firstFew([1, 2, 3, 4, 5], 3)).toEqual({ shown: [1, 2, 3], more: 2 });
  });

  it('has nothing more when the list is short', () => {
    expect(firstFew([1, 2], 3)).toEqual({ shown: [1, 2], more: 0 });
  });
});
