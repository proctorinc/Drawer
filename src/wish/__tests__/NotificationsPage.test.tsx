import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { MainSwitch } from '../NotificationsPage';
import { NotifyChoices, TurnOnNotifications } from '../Notify';

const paused: Array<boolean> = [];
vi.mock('../api', () => ({
  usePauseNotifications: () => ({
    isPending: false,
    isError: false,
    mutate: (p: boolean) => paused.push(p),
  }),
  useSetNotify: () => ({}),
}));

let allow = true;
const turnOn = vi.fn(() => Promise.resolve(allow));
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
  turnOn.mockClear();
  allow = true;
});

const off = { permission: 'default' as const, subscription: null };
const on = {
  permission: 'granted' as const,
  subscription: {} as PushSubscription,
};

describe('TurnOnNotifications', () => {
  it('offers to enable notifications on a device without them', () => {
    device = { ...device, ...off };
    render(<TurnOnNotifications />);
    fireEvent.click(
      screen.getByRole('button', { name: /enable notifications/ }),
    );
    expect(turnOn).toHaveBeenCalled();
  });

  it('says why when the browser blocks them', () => {
    device = { ...device, permission: 'denied', subscription: null };
    render(<TurnOnNotifications />);
    expect(screen.getByText(/blocked/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('MainSwitch', () => {
  it('switches them off and on', () => {
    device = { ...device, ...on };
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
});

describe('NotifyChoices', () => {
  const saved = {
    on: { bought: true, added: false, questions: true },
    can: { bought: true, added: true, questions: true },
  };
  const all = () =>
    screen.getByRole('switch', { name: 'all notifications for this list' });

  it('never offers a giver what’s bought', () => {
    device = { ...device, ...on };
    render(
      <NotifyChoices
        notify={{
          on: { bought: false, added: true, questions: true },
          can: { bought: false, added: true, questions: true },
        }}
        role="giver"
        onChange={() => {}}
      />,
    );
    expect(screen.queryByText('something’s bought')).toBeNull();
    expect(screen.getByText('new things')).toBeTruthy();
  });

  it('shows what’s saved once the device has notifications', () => {
    device = { ...device, ...on };
    render(<NotifyChoices notify={saved} role="admin" onChange={() => {}} />);
    expect(all().getAttribute('aria-checked')).toBe('true');
  });

  it('is only a button to turn them on until the device has them', () => {
    device = { ...device, ...off };
    const onChange = vi.fn();
    render(<NotifyChoices notify={saved} role="admin" onChange={onChange} />);
    expect(screen.queryByRole('switch')).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: /enable notifications/ }),
    );
    expect(turnOn).toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('says why where notifications are blocked', () => {
    device = { ...device, permission: 'denied', subscription: null };
    render(<NotifyChoices notify={saved} role="admin" onChange={() => {}} />);
    expect(screen.getByText(/blocked/)).toBeTruthy();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
