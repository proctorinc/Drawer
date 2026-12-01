import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import Keyboard from '../Keyboard';

afterEach(cleanup);

const column = (name: string) =>
  screen.getByRole('button', { name }).style.gridColumn;

describe('Keyboard', () => {
  it('staggers its rows like a real keyboard: A half a key in, Z under S', () => {
    render(<Keyboard disabled={false} onKey={vi.fn()} />);
    expect(column('Q')).toBe('1 / span 2');
    expect(column('A')).toBe('2 / span 2');
    expect(column('S')).toBe('4 / span 2');
    expect(column('Z')).toBe(column('S'));
    // Backspace fills the rest of the bottom row, to the right edge with P
    expect(column('backspace')).toBe('18 / 21');
    expect(column('P')).toBe('19 / span 2');
  });

  it('types letters and backspaces', () => {
    const onKey = vi.fn();
    render(<Keyboard disabled={false} onKey={onKey} />);
    fireEvent.click(screen.getByRole('button', { name: 'Z' }));
    fireEvent.click(screen.getByRole('button', { name: 'backspace' }));
    expect(onKey.mock.calls).toEqual([
      [{ type: 'letter', letter: 'Z' }],
      [{ type: 'backspace' }],
    ]);
  });
});
