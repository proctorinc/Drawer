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
// Off production, the app's own questions are asked too; .env isn't always there to say so
vi.mock('@/config/Config', () => ({ Config: { ENV: 'development' } }));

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
      // clothing asks size, fit, color, and with a link exact: size is answered and color skipped
      item(1, {
        url: 'https://shop.example/sweater',
        category: 'clothing',
        details: { size: 'M', color: '' },
      }),
      // other asks color; no link, so not exact
      item(2, {}),
      // these aren't asked about: bought, a giver's idea, an extra
      item(3, { claim: { by: null, mine: false } }),
      item(4, { suggestedBy: { id: 'x' } as Item['suggestedBy'] }),
      item(5, { extra: true }),
    ];
    expect(openCount(askable(list(items)))).toBe(3);
    expect(askable(list(items, 'giver'))).toEqual([]);
  });

  it("leaves out the app's own questions in production: only givers' are asked", () => {
    const asked = {
      id: 9,
      question: 'which size?',
      askedBy: null,
      answer: '',
      mine: false,
    };
    const items = [
      item(1, { category: 'clothing' }),
      item(2, { questions: [asked, { ...asked, id: 10, answer: 'M' }] }),
    ];
    expect(askable(list(items), false).map((i) => i.id)).toEqual([2]);
    expect(openCount(askable(list(items), false), false)).toBe(1);
    // Elsewhere both kinds are asked
    expect(openCount(askable(list(items), true), true)).toBe(5);
  });
});

describe('AnswerQuestions', () => {
  it('asks one at a time; a tap, typing or a skip each settle one, save it and move on', async () => {
    const things = [
      item(1, {
        name: 'wool sweater',
        url: 'https://shop.example/sweater',
        category: 'clothing',
      }),
      // No link: only its color is asked
      item(2, { name: 'mug', category: 'kitchen' }),
    ];
    render(<AnswerQuestions list={list(things)} onClose={vi.fn()} />);
    expect(screen.getByText('1 of 5')).toBeTruthy();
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
    // The mug's one, skipped
    expect(screen.getByText('mug')).toBeTruthy();
    expect(screen.getByText('5 of 5')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'skip' }));
    });
    expect(screen.getByText('all done')).toBeTruthy();

    // Each save carries all of the thing's answers so far
    expect(saves).toEqual([
      { itemId: 1, details: { size: 'M' } },
      { itemId: 1, details: { size: 'M', fit: '' } },
      { itemId: 1, details: { size: 'M', fit: '', color: 'navy' } },
      {
        itemId: 1,
        details: { size: 'M', fit: '', color: 'navy', exact: 'exactly this' },
      },
      { itemId: 2, details: { color: '' } },
    ]);
  });

  it('goes back to any of them to change what was said', async () => {
    const things = [
      item(1, {
        name: 'wool sweater',
        url: 'https://shop.example/sweater',
        category: 'clothing',
      }),
    ];
    render(<AnswerQuestions list={list(things)} onClose={vi.fn()} />);
    const tap = (name: string) =>
      act(async () => {
        fireEvent.click(screen.getByRole('button', { name }));
      });
    const picked = (name: string) =>
      screen.getByRole('button', { name }).getAttribute('aria-pressed');
    // size: tapped; fit: tapped; color: typed
    await tap('M');
    await tap('regular');
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'navy' },
    });
    await act(async () => {
      fireEvent.submit(screen.getByRole('textbox').closest('form')!);
    });
    expect(screen.getByText('4 of 4')).toBeTruthy();

    // Back: the color typed is in its box; back twice: the size picked is picked
    await tap('back');
    expect(screen.getByRole('textbox').value).toBe('navy');
    await tap('back');
    expect(picked('regular')).toBe('true');
    await tap('back');
    expect(picked('M')).toBe('true');
    expect(screen.getByRole('textbox').value).toBe('');

    // Changed: saved again, and on to the next; the same answer again isn't
    await tap('L');
    await tap('regular');
    expect(screen.getByText('3 of 4')).toBeTruthy();
    expect(saves).toEqual([
      { itemId: 1, details: { size: 'M' } },
      { itemId: 1, details: { size: 'M', fit: 'regular' } },
      { itemId: 1, details: { size: 'M', fit: 'regular', color: 'navy' } },
      { itemId: 1, details: { size: 'L', fit: 'regular', color: 'navy' } },
    ]);

    // Back, then on again past the fit picked: it's kept, not skipped, and not saved again
    await tap('back');
    await tap('next');
    expect(screen.getByText('3 of 4')).toBeTruthy();
    expect(saves).toHaveLength(4);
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
    expect(screen.getByText('all done')).toBeTruthy();
    expect(answers).toEqual([
      { itemId: 1, questionId: 10, answer: 'yes, top rack' },
      { itemId: 2, questionId: 20, answer: 'warm' },
    ]);
    expect(saves).toEqual([]);
  });
});
