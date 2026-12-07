import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { sheetParam } from '../sheetParam';
import { AddThings } from '../AddThings';
import { ConfirmProvider } from '../ui';

vi.mock('../api', () => ({ fetchPreview: vi.fn(() => new Promise(() => {})) }));

const setUp = async () => {
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: '/list',
    validateSearch: sheetParam,
    component: () => (
      <ConfirmProvider>
        <AddThings sheet="add" label="add" onAdd={() => {}} />
      </ConfirmProvider>
    ),
  });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ['/list?sheet=add'] }),
  });
  await act(() => router.load());
  render(<RouterProvider router={router} />);
  return screen.findByPlaceholderText(/cozy socks/);
};

const type = (box: HTMLElement, value: string) =>
  act(() => {
    fireEvent.change(box, { target: { value } });
  });

describe('AddThings', () => {
  afterEach(cleanup);

  it('keeps a row as its line is typed, and adds new ones for new lines', async () => {
    const box = await setUp();
    await type(box, 'so');
    const names = () => screen.getAllByLabelText('name');
    const row = names()[0].closest('li');
    await type(box, 'socks');
    // The same row, its words changed: not remade (and risen in again) every letter
    expect(names()[0].value).toBe('socks');
    expect(names()[0].closest('li')).toBe(row);
    await type(box, 'socks\nbo');
    await type(box, 'socks\nbook');
    expect(names().map((n) => n.value)).toEqual(['socks', 'book']);
    expect(names()[0].closest('li')).toBe(row);
  });
});
