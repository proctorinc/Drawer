import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { ItemSheet } from '../ItemSheet';
import type { Item, WishList } from '../types';

const gets: Array<{ itemId: number; got: boolean }> = [];
const played: Array<unknown> = [];
vi.mock('../api', () => ({
  isForbidden: () => false,
  useGotIt: () => ({
    mutateAsync: (v: { itemId: number; got: boolean }) => {
      gets.push(v);
      return Promise.resolve();
    },
    mutate: (v: { itemId: number; got: boolean }) => gets.push(v),
    isPending: false,
    error: null,
  }),
  useAcceptIdea: () => ({ mutate: vi.fn(), isPending: false, isError: false }),
  useAskQuestion: () => ({
    mutateAsync: (v: { itemId: number; question: string }) => {
      asks.push(v);
      return Promise.resolve();
    },
    isPending: false,
    isError: false,
  }),
  useAnswerQuestion: () => ({
    mutateAsync: vi.fn(() => Promise.resolve()),
    isPending: false,
    isError: false,
  }),
  useRemoveQuestion: () => ({
    mutate: vi.fn(),
    isPending: false,
    isError: false,
  }),
}));
const asks: Array<{ itemId: number; question: string }> = [];
vi.mock('../motion', () => ({
  calm: () => true,
  mark: vi.fn(),
  useMoment: () => (spec: unknown) => played.push(spec),
  useNote: () => vi.fn(),
}));
vi.mock('../sound', () => ({
  open: vi.fn(),
  close: vi.fn(),
  removed: vi.fn(),
  added: vi.fn(),
  saved: vi.fn(),
}));

const item = (changes: Partial<Item>): Item => ({
  id: 7,
  name: 'wool sweater',
  url: 'https://www.amazon.com/dp/B000TEST',
  image: '',
  price: '$40',
  note: 'the cozy kind',
  starred: true,
  quantity: 2,
  details: { size: 'M', color: 'navy', exact: 'anything like it' },
  category: 'clothing',
  suggestedBy: null,
  ideaFrom: null,
  extra: false,
  canEdit: false,
  claim: null,
  questions: [],
  ...changes,
});

const giverList = {
  id: 'l',
  role: 'giver',
  canClaim: true,
  ended: false,
  items: [],
} as unknown as WishList;

beforeEach(() => {
  gets.length = 0;
  asks.length = 0;
  played.length = 0;
});
afterEach(cleanup);

describe('ItemSheet', () => {
  it('shows everything about it, every answer labelled by its question', () => {
    render(<ItemSheet list={giverList} item={item({})} onClose={vi.fn()} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('wool sweater');
    expect(dialog.textContent).toContain('×2');
    expect(dialog.textContent).toContain('$40');
    expect(dialog.textContent).toContain('must have');
    expect(dialog.textContent).toContain('the cozy kind');
    expect(
      screen.getByRole('link', { name: /see it at amazon/i }),
    ).toBeTruthy();
    const terms = [...dialog.querySelectorAll('dt')].map((d) => d.textContent);
    const answers = [...dialog.querySelectorAll('dd')].map(
      (d) => d.textContent,
    );
    expect(terms).toEqual(['size', 'color', 'this one, or something like it?']);
    expect(answers).toEqual(['M', 'navy', 'anything like it']);
    // A giver has nothing to change
    expect(screen.queryByRole('button', { name: /change it/i })).toBeNull();
  });

  it("I'll get it buys it, plays the moment and closes the sheet", async () => {
    const onClose = vi.fn();
    render(<ItemSheet list={giverList} item={item({})} onClose={onClose} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: "I'll get it" }));
    });
    expect(gets).toEqual([{ itemId: 7, got: true }]);
    expect(played).toHaveLength(1);
    await waitFor(() => expect(onClose).toHaveBeenCalledWith(undefined));
  });

  it('yours, the button undoes it; someone else has it, no button at all', () => {
    const mine = item({
      claim: { by: { id: 'u3', username: 'me' } as never, mine: true },
    });
    const { unmount } = render(
      <ItemSheet list={giverList} item={mine} onClose={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /undo/i }));
    expect(gets).toEqual([{ itemId: 7, got: false }]);
    unmount();

    const theirs = item({
      claim: {
        by: { id: 'u4', username: 'robin', fullName: 'Robin Doe' } as never,
        mine: false,
      },
    });
    render(<ItemSheet list={giverList} item={theirs} onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: "I'll get it" })).toBeNull();
    expect(screen.getByRole('dialog').textContent).toContain(
      'Robin is getting it',
    );
  });

  it("change it closes the sheet into the list's drawer", async () => {
    const onClose = vi.fn();
    const adminList = {
      ...giverList,
      role: 'admin',
      canClaim: false,
    } as WishList;
    render(
      <ItemSheet
        list={adminList}
        item={item({ canEdit: true })}
        onClose={onClose}
      />,
    );
    expect(screen.queryByRole('button', { name: "I'll get it" })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /change it/i }));
    });
    await waitFor(() => expect(onClose).toHaveBeenCalledWith('edit'));
  });

  it("a giver sees what's been asked and answered, and asks their own", async () => {
    const robin = {
      id: 'r',
      username: 'robin',
      fullName: 'Robin Doe',
    } as never;
    const thing = item({
      questions: [
        {
          id: 1,
          question: 'wool or cotton?',
          askedBy: robin,
          answer: 'wool',
          mine: false,
        },
        {
          id: 2,
          question: 'what length?',
          askedBy: null,
          answer: '',
          mine: false,
        },
      ],
    });
    render(<ItemSheet list={giverList} item={thing} onClose={vi.fn()} />);
    const section = screen.getByRole('region', { name: 'questions' });
    expect(section.textContent).toContain('Robin: wool or cotton?');
    expect(section.textContent).toContain('wool');
    expect(section.textContent).toContain('a friend: what length?');
    expect(section.textContent).toContain('not answered yet');
    // Not theirs: no taking it back
    expect(screen.queryByRole('button', { name: /take back/i })).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: 'ask' }), {
      target: { value: ' does it run small? ' },
    });
    await act(async () => {
      fireEvent.submit(
        screen.getByRole('textbox', { name: 'ask' }).closest('form')!,
      );
    });
    expect(asks).toEqual([{ itemId: 7, question: 'does it run small?' }]);
  });
});
