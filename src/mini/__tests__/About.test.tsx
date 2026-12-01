import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AboutModal, hasSeenAbout } from '../About';
import { hasSeenRules } from '../Rules';
import type { User } from '@/api/Api';

vi.mock('@/api/apiClient', () => ({ fetchAPI: vi.fn() }));
vi.mock('@/auth/hooks/useUser', () => ({
  default: () => ({ id: 'me', username: 'me' }),
}));
vi.mock('@/pages/profile/components/profile-icons/UserProfileIcon', () => ({
  UserProfileIcon: ({ user: u }: { user: User }) => (
    <i data-testid="face">{u.id}</i>
  ),
}));

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('AboutModal', () => {
  it('walks through how Late Edition works, and remembers once seen', () => {
    let closed = false;
    render(<AboutModal onClose={() => (closed = true)} />);
    expect(screen.getByText('about late edition · 1 of 3')).toBeTruthy();
    expect(screen.getByText('a mini a day')).toBeTruthy();

    for (const title of ['race your friends', 'the weekly special']) {
      fireEvent.click(screen.getByRole('button', { name: 'next page' }));
      expect(screen.getByText(title)).toBeTruthy();
    }

    expect(hasSeenAbout()).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'got it' }));
    expect(closed).toBe(true);
    expect(hasSeenAbout()).toBe(true);
    // Its own memory: the play rules are still unseen
    expect(hasSeenRules()).toBe(false);
  });

  it('flips back with the arrow keys and closes on escape', () => {
    let closed = false;
    render(<AboutModal onClose={() => (closed = true)} />);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByText('race your friends')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.getByText('a mini a day')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(closed).toBe(true);
  });
});
