import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MainSwitch } from '../NotificationsPage';

const paused: Array<boolean> = [];
vi.mock('../api', () => ({
  usePauseNotifications: () => ({
    isPending: false,
    isError: false,
    mutate: (p: boolean) => paused.push(p),
  }),
  useSetNotify: () => ({}),
}));

const turnOn = vi.fn(() => Promise.resolve());
let device = {
  isSupported: true,
  permission: 'default' as NotificationPermission,
  subscription: null as PushSubscription | null,
  hasChecked: true,
};
vi.mock('@/notifications/NotificationContext', () => ({
  useNotifications: () => ({
    ...device,
    subscribeToPush: turnOn,
    error: null,
  }),
}));

afterEach(() => {
  cleanup();
  paused.length = 0;
});

describe('MainSwitch', () => {
  it('offers to enable notifications on a device without them', () => {
    device = { ...device, permission: 'default', subscription: null };
    render(<MainSwitch paused={false} />);
    expect(screen.queryByRole('switch')).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: /enable notifications/ }),
    );
    expect(turnOn).toHaveBeenCalled();
  });

  it('switches them off and on once the device has them', () => {
    device = {
      ...device,
      permission: 'granted',
      subscription: {} as PushSubscription,
    };
    const { rerender } = render(<MainSwitch paused={false} />);
    const toggle = screen.getByRole('switch', { name: 'notifications' });
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(toggle);
    expect(paused).toEqual([true]);

    rerender(<MainSwitch paused />);
    expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe(
      'false',
    );
    fireEvent.click(screen.getByRole('switch'));
    expect(paused).toEqual([true, false]);
  });

  it('says why when the browser blocks them', () => {
    device = { ...device, permission: 'denied', subscription: null };
    render(<MainSwitch paused={false} />);
    expect(screen.getByText(/blocked/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
