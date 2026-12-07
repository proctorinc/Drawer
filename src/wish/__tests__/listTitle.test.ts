import { describe, expect, it } from 'vitest';
import { defaultTitle, listTitle } from '../ui';

const ann = { id: 'ann', username: 'ann_l', fullName: 'Ann Lee' };
const don = { id: 'don', username: 'don_proctor', fullName: 'Pa Proctor' };
const base = { title: '', forName: '', forUser: null, admins: [ann] };

describe('listTitle', () => {
  it('keeps a title someone gave it', () => {
    expect(listTitle({ ...base, kind: 'me', title: 'Birthday!' }, 'bo')).toBe(
      'Birthday!',
    );
  });

  it('names an untitled list for whose it is, from names as they are now', () => {
    expect(listTitle({ ...base, kind: 'me' }, 'ann')).toBe('My wishlist');
    expect(listTitle({ ...base, kind: 'me' }, 'bo')).toBe("Ann's wishlist");
    const forPa = {
      ...base,
      kind: 'someone',
      forName: 'Pa',
      forUser: don,
      admins: [ann, don],
    };
    expect(listTitle(forPa, 'ann')).toBe("Pa's wishlist");
    expect(listTitle({ ...base, kind: 'us', admins: [ann, don] }, 'don')).toBe(
      'Our wishlist',
    );
    expect(listTitle({ ...base, kind: 'us', admins: [ann, don] }, 'bo')).toBe(
      "Ann & Pa's wishlist",
    );
    expect(listTitle({ ...base, kind: 'us', forName: 'Sam' }, 'bo')).toBe(
      "Ann & Sam's wishlist",
    );
  });

  it('suggests the same while making one', () => {
    expect(defaultTitle('someone', 'James')).toBe("James' wishlist");
    expect(defaultTitle('someone', '')).toBe('Their wishlist');
  });
});
