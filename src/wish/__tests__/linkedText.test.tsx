import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LinkedText, splitLinks } from '../LinkedText';

const named: Record<string, string> = {
  'https://www.amazon.com/hz/wishlist/ls/ABC': "Matt's Wish List",
};
vi.mock('../api', () => ({
  fetchPreview: (url: string) =>
    url in named
      ? Promise.resolve({ url, name: named[url], image: '', price: '' })
      : Promise.reject(new Error('turned away')),
}));

afterEach(cleanup);

const show = (text: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <p>
        <LinkedText text={text} />
      </p>
    </QueryClientProvider>,
  );

describe('splitLinks', () => {
  it('finds links among words, leaving the sentence its full stop', () => {
    expect(
      splitLinks('my list: https://www.amazon.com/hz/wishlist/ls/ABC. thanks!'),
    ).toEqual([
      { text: 'my list: ' },
      {
        url: 'https://www.amazon.com/hz/wishlist/ls/ABC',
        href: 'https://www.amazon.com/hz/wishlist/ls/ABC',
      },
      { text: '. thanks!' },
    ]);
  });

  it('opens a www. link over https', () => {
    expect(splitLinks('(www.target.com/gift-registry)')).toEqual([
      { text: '(' },
      {
        url: 'www.target.com/gift-registry',
        href: 'https://www.target.com/gift-registry',
      },
      { text: ')' },
    ]);
  });

  it('keeps words without links as they are', () => {
    expect(splitLinks('just socks')).toEqual([{ text: 'just socks' }]);
  });
});

describe('LinkedText', () => {
  it('makes a link a tag named by its page, opening it', async () => {
    show('my list: https://www.amazon.com/hz/wishlist/ls/ABC thanks!');
    const tag = await screen.findByRole('link', { name: /Matt's Wish List/ });
    expect(tag.getAttribute('href')).toBe(
      'https://www.amazon.com/hz/wishlist/ls/ABC',
    );
    expect(tag.getAttribute('target')).toBe('_blank');
    expect(screen.getByText(/my list:/)).toBeTruthy();
  });

  it("names a page that won't say by its shop", async () => {
    show('see www.target.com/gift-registry/xyz');
    expect(await screen.findByRole('link', { name: /Target/ })).toBeTruthy();
  });
});

describe('LinkedText, small', () => {
  it("sits above a card's own pressable", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <LinkedText
          text="this one: https://www.amazon.com/hz/wishlist/ls/ABC"
          small
        />
      </QueryClientProvider>,
    );
    const tag = await screen.findByRole('link', { name: /Matt's Wish List/ });
    expect(tag.className).toContain('z-[2]');
  });
});
