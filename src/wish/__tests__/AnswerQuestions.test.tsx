import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { AnswerQuestions, askable, openCount } from '../AnswerQuestions';
import type { Item, WishList } from '../types';

const saves: Array<{ itemId: number; details: unknown }> = [];
vi.mock('../api', () => ({
  useEditItem: () => ({
    mutateAsync: ({
      itemId,
      item,
    }: {
      itemId: number;
      item: { details: unknown };
    }) => {
      saves.push({ itemId, details: item.details });
      return Promise.resolve();
    },
  }),
}));
vi.mock('../sound', () => ({ open: vi.fn(), close: vi.fn() }));

const item = (id: number, changes: Partial<Item>): Item => ({
  id,
  name: `thing ${id}`,
  url: '',
  image: '',
  price: '',
  note: '',
  starred: false,
  quantity: 1,
  details: {},
  category: 'other',
  suggestedBy: null,
  extra: false,
  canEdit: true,
  claim: null,
  ...changes,
});

const list = (items: Array<Item>, role: 'admin' | 'giver' = 'admin') =>
  ({ id: 'l', role, items }) as unknown as WishList;

beforeEach(() => {
  saves.length = 0;
  // jsdom has neither
  window.matchMedia = vi.fn(() => ({ matches: true })) as never;
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('which questions are open', () => {
  it("counts the list's own things' unanswered, unskipped questions, for its runners", () => {
    const items = [
      // clothing asks size, fit, color, exact: size is answered and color skipped
      item(1, { category: 'clothing', details: { size: 'M', color: '' } }),
      // other asks color, exact
      item(2, {}),
      // these aren't asked about: bought, a giver's idea, an extra
      item(3, { claim: { by: null, mine: false } }),
      item(4, { suggestedBy: { id: 'x' } as Item['suggestedBy'] }),
      item(5, { extra: true }),
    ];
    expect(openCount(askable(list(items)))).toBe(4);
    expect(askable(list(items, 'giver'))).toEqual([]);
  });
});

describe('AnswerQuestions', () => {
  it('asks one at a time; a tap, typing or a skip each settle one and save it', async () => {
    const things = [
      item(1, { name: 'wool sweater', category: 'clothing' }),
      item(2, { name: 'mug', category: 'kitchen' }),
    ];
    render(<AnswerQuestions list={list(things)} onClose={vi.fn()} />);
    expect(
      screen.getByText('6 to go · answer or skip, only answers show'),
    ).toBeTruthy();
    expect(screen.getByText('what size?')).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'M' }));
    });
    expect(screen.getByText('what fit do they like?')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'skip' }));
    });
    // color: typed
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: ' navy ' },
    });
    await act(async () => {
      fireEvent.submit(screen.getByRole('textbox').closest('form')!);
    });
    // exact: the sweater's last; then the mug's first
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'exactly this' }));
    });
    expect(screen.getByText('mug')).toBeTruthy();
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'skip the rest for this one' }),
      );
    });
    expect(screen.getByText('all settled')).toBeTruthy();

    // Each save carries all of the thing's answers so far
    expect(saves).toEqual([
      { itemId: 1, details: { size: 'M' } },
      { itemId: 1, details: { size: 'M', fit: '' } },
      { itemId: 1, details: { size: 'M', fit: '', color: 'navy' } },
      {
        itemId: 1,
        details: { size: 'M', fit: '', color: 'navy', exact: 'exactly this' },
      },
      { itemId: 2, details: { color: '', exact: '' } },
    ]);
  });
});
