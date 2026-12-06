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
const answers: Array<{ itemId: number; questionId: number; answer: string }> =
  [];
vi.mock('../api', () => ({
  useAnswerQuestion: () => ({
    mutateAsync: (v: {
      itemId: number;
      questionId: number;
      answer: string;
    }) => {
      answers.push(v);
      return Promise.resolve();
    },
  }),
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
  questions: [],
  ...changes,
});

const list = (items: Array<Item>, role: 'admin' | 'giver' = 'admin') =>
  ({ id: 'l', role, items }) as unknown as WishList;

beforeEach(() => {
  saves.length = 0;
  answers.length = 0;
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

  it("asks givers' own questions first; later leaves one for another time", async () => {
    const robin = { id: 'r', username: 'robin', fullName: 'Robin Doe' };
    const asked = (id: number, question: string) => ({
      id,
      question,
      askedBy: robin as Item['questions'][number]['askedBy'],
      answer: '',
      mine: false,
    });
    const things = [
      // Its own questions are all settled; a giver asked two things, one answered already
      item(1, {
        name: 'mug',
        category: 'kitchen',
        details: { color: '', exact: '' },
        questions: [
          asked(10, 'is it dishwasher safe?'),
          { ...asked(11, 'which size?'), answer: '12oz' },
          asked(12, 'any colour?'),
        ],
      }),
      // Bought: its app questions aren't asked any more, but a giver's still is
      item(2, {
        name: 'lamp',
        claim: { by: null, mine: false },
        questions: [asked(20, 'warm or cool light?')],
      }),
    ];
    expect(openCount(askable(list(things)))).toBe(3);
    render(<AnswerQuestions list={list(things)} onClose={vi.fn()} />);
    expect(screen.getByText('is it dishwasher safe?')).toBeTruthy();
    expect(screen.getAllByText('Robin asks').length).toBe(1);
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'yes, top rack' },
    });
    await act(async () => {
      fireEvent.submit(screen.getByRole('textbox').closest('form')!);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'later' }));
    });
    expect(screen.getByText('warm or cool light?')).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'warm' },
    });
    await act(async () => {
      fireEvent.submit(screen.getByRole('textbox').closest('form')!);
    });
    expect(screen.getByText('all settled')).toBeTruthy();
    expect(answers).toEqual([
      { itemId: 1, questionId: 10, answer: 'yes, top rack' },
      { itemId: 2, questionId: 20, answer: 'warm' },
    ]);
    expect(saves).toEqual([]);
  });
});
