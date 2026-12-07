import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { sheetParam, useSheetParam } from '../sheetParam';

/** A page with one sheet, its state written out */
const Page = () => {
  const sheet = useSheetParam('add');
  return (
    <div>
      <button onClick={() => sheet.open()}>open</button>
      <button onClick={sheet.closed}>closed</button>
      <p data-testid="state">
        {sheet.shown ?? 'none'} {sheet.gone ? 'gone' : 'here'}
      </p>
    </div>
  );
};

const setUp = async (at: string) => {
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: '/list',
    validateSearch: sheetParam,
    component: Page,
  });
  const other = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: () => <p>home</p>,
  });
  const history = createMemoryHistory({ initialEntries: ['/', at] });
  const router = createRouter({
    routeTree: root.addChildren([page, other]),
    history,
  });
  await act(() => router.load());
  render(<RouterProvider router={router} />);
  await screen.findByTestId('state');
  return { router, history };
};

const state = () => screen.getByTestId('state').textContent;
const click = (name: string) =>
  act(async () => {
    screen.getByText(name).click();
    await new Promise((r) => setTimeout(r, 10));
  });

describe('useSheetParam', () => {
  afterEach(cleanup);

  it('opens with a history step, and closing pops it', async () => {
    const { router, history } = await setUp('/list');
    expect(state()).toBe('none here');
    await click('open');
    expect(router.state.location.search).toEqual({ sheet: 'add' });
    expect(state()).toBe('add here');
    const steps = history.length;
    await click('closed');
    expect(state()).toBe('none here');
    expect(router.state.location.href).toBe('/list');
    // Popped, not pushed: forward is where the sheet was
    expect(history.length).toBe(steps);
    expect(history.location.state.__TSR_index).toBe(1);
  });

  it('the back button takes it away, and then it closes quietly', async () => {
    const { router } = await setUp('/list');
    await click('open');
    await act(async () => {
      router.history.back();
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(state()).toBe('add gone');
    await click('closed');
    expect(state()).toBe('none here');
    expect(router.state.location.href).toBe('/list');
  });

  it('a link with it opens it, and closing just takes it out of the URL', async () => {
    const { router, history } = await setUp('/list?sheet=add');
    expect(state()).toBe('add here');
    await click('closed');
    expect(state()).toBe('none here');
    expect(router.state.location.href).toBe('/list');
    // Replaced, so back goes where it would have
    expect(history.location.state.__TSR_index).toBe(1);
  });
});
