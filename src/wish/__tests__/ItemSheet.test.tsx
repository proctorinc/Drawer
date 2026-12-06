import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { ItemSheet as Sheet } from '../ItemSheet';
import { ConfirmProvider } from '../ui';
import type { ComponentProps } from 'react';
import type { Item, WishList } from '../types';

/** The sheet as the list has it: inside Wishlist's "are you sure?" */
const ItemSheet = (props: ComponentProps<typeof Sheet>) => (
  <ConfirmProvider>
    <Sheet {...props} />
  </ConfirmProvider>
);

const gets: Array<{ itemId: number; got: boolean }> = [];
const edits: Array<{ itemId: number; item: unknown }> = [];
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
  useEditItem: () => ({
    mutate: (v: { itemId: number; item: unknown }) => edits.push(v),
    isPending: false,
    isError: false,
  }),
  fetchPreview: () => new Promise(() => {}),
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
  edits.length = 0;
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

  const adminList = {
    ...giverList,
    role: 'admin',
    canClaim: false,
  } as WishList;

  it('whoever can change it changes it right there, and save shows once changed', () => {
    render(
      <ItemSheet
        list={adminList}
        item={item({ canEdit: true })}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: "I'll get it" })).toBeNull();
    expect(screen.queryByRole('button', { name: /change it/i })).toBeNull();
    const name = screen.getByRole('textbox', { name: 'what is it?' });
    expect(name).toHaveProperty('value', 'wool sweater');
    expect(screen.getByRole('textbox', { name: 'price' })).toHaveProperty(
      'value',
      '$40',
    );
    // Nothing changed yet: nothing to save
    expect(screen.queryByRole('button', { name: 'save' })).toBeNull();
    fireEvent.change(name, { target: { value: 'merino sweater' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'size' }), {
      target: { value: 'L' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    expect(edits).toHaveLength(1);
    expect(edits[0]).toMatchObject({
      itemId: 7,
      item: { name: 'merino sweater', details: { size: 'L' } },
    });
  });

  it('closing with changes asks first; taking it off hands back remove', async () => {
    const onClose = vi.fn();
    render(
      <ItemSheet
        list={adminList}
        item={item({ canEdit: true })}
        onClose={onClose}
      />,
    );
    fireEvent.change(screen.getByRole('textbox', { name: 'note' }), {
      target: { value: 'any color' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'close' }));
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByRole('button', { name: 'keep editing' }));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /take it off/i }));
    await screen.findByRole('alertdialog');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'take it off' }));
    });
    await waitFor(() => expect(onClose).toHaveBeenCalledWith('remove'));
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
