import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MainSwitch, TurnOnNotifications } from '../NotificationsPage';
import { NotifyChoices } from '../Notify';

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

  it('shows all off until the device has them, and saves once it says yes', async () => {
    device = { ...device, ...off };
    const onChange = vi.fn();
    render(<NotifyChoices notify={saved} role="admin" onChange={onChange} />);
    expect(all().getAttribute('aria-checked')).toBe('false');
    fireEvent.click(all());
    expect(turnOn).toHaveBeenCalled();
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({
        bought: true,
        added: true,
        questions: true,
      }),
    );
  });

  it('changes nothing when the browser says no', async () => {
    device = { ...device, ...off };
    allow = false;
    const onChange = vi.fn();
    render(<NotifyChoices notify={saved} role="admin" onChange={onChange} />);
    fireEvent.click(all());
    await waitFor(() => expect(turnOn).toHaveBeenCalled());
    await Promise.resolve();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('can’t be switched where notifications are blocked', () => {
    device = { ...device, permission: 'denied', subscription: null };
    const onChange = vi.fn();
    render(<NotifyChoices notify={saved} role="admin" onChange={onChange} />);
    fireEvent.click(all());
    expect(turnOn).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });
});
