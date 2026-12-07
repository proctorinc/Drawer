import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { useLinkPreview } from '../ItemFields';
import type { ItemInput, LinkPreview } from '../types';

let preview: LinkPreview = { url: '', name: '', image: '', price: '' };
vi.mock('../api', () => ({
  fetchPreview: () => Promise.resolve(preview),
}));

const start: ItemInput = {
  name: 'Kettle',
  url: 'https://shop.example/old',
  image: 'https://shop.example/old.jpg',
  price: '$20',
  note: '',
  starred: false,
};

/** The hook over an item it changes, with the link changed to url */
const relink = async (url: string) => {
  vi.useFakeTimers();
  const { result } = renderHook(() => {
    const [item, setItem] = useState(start);
    useLinkPreview(item, setItem);
    return { item, setItem };
  });
  act(() => result.current.setItem({ ...result.current.item, url }));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(500);
  });
  return result.current.item;
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('a new link', () => {
  it("swaps the name and picture for the link's own, keeping the price", async () => {
    preview = {
      url: 'https://shop.example/new',
      name: 'Teapot',
      image: 'https://shop.example/new.jpg',
      price: '$30',
    };
    const item = await relink('https://shop.example/new');
    expect(item.image).toBe('https://shop.example/new.jpg');
    expect(item.name).toBe('Teapot');
    expect(item.price).toBe('$20');
  });

  it('keeps the name and picture when its page has neither', async () => {
    preview = { url: '', name: '', image: '', price: '' };
    const item = await relink('https://shop.example/new');
    expect(item.name).toBe('Kettle');
    expect(item.image).toBe('https://shop.example/old.jpg');
  });
});
