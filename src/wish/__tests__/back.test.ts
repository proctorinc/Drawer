import { beforeEach, describe, expect, it } from 'vitest';
import { parentOf, parentsOf, seedWishHistory } from '../back';

describe('parentOf', () => {
  it('backs each page out to the page above it', () => {
    expect(parentOf('/wish')).toBeNull();
    expect(parentOf('/wish/')).toBeNull();
    expect(parentOf('/wish/new')).toBe('/wish');
    expect(parentOf('/wish/abc')).toBe('/wish');
    expect(parentOf('/wish/abc/')).toBe('/wish');
    expect(parentOf('/wish/abc/settings')).toBe('/wish/abc');
    expect(parentOf('/mini/today')).toBeNull();
  });
  it('lists the parents farthest first', () => {
    expect(parentsOf('/wish/abc/settings')).toEqual(['/wish', '/wish/abc']);
    expect(parentsOf('/wish')).toEqual([]);
  });
});

describe('seedWishHistory', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it('puts the parents behind a page you land on', () => {
    window.history.replaceState(null, '', '/wish/abc/settings?sheet=1');
    const before = window.history.length;
    seedWishHistory();
    expect(window.location.pathname).toBe('/wish/abc/settings');
    expect(window.location.search).toBe('?sheet=1');
    expect(window.history.state.__TSR_index).toBe(2);
    expect(window.history.length).toBe(before + 2);
    expect(JSON.parse(sessionStorage.getItem('wish-back-trail')!)).toEqual({
      0: '/wish',
      1: '/wish/abc',
      2: '/wish/abc/settings',
    });
  });

  it('leaves history alone on a reload', () => {
    window.history.replaceState({ __TSR_index: 4, key: 'k' }, '', '/wish/abc');
    const before = window.history.length;
    seedWishHistory();
    expect(window.history.length).toBe(before);
    expect(window.history.state.__TSR_index).toBe(4);
  });
});
