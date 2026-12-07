import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { AndroidInstallTip } from '../NotificationsPage';
import { TurnOnNotifications } from '../Notify';
import { platform } from '../install';

vi.mock('../api', () => ({
  usePauseNotifications: () => ({}),
  useNotificationSettings: () => ({}),
  useSetNotify: () => ({}),
}));

let supported = true;
vi.mock('@/notifications/NotificationContext', () => ({
  useNotifications: () => ({
    isSupported: supported,
    permission: 'default',
    subscription: null,
    hasChecked: true,
    subscribeToPush: () => Promise.resolve(true),
    error: null,
  }),
}));

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';

const as = (ua: string, { homeScreen = false } = {}) => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
  window.matchMedia = ((q: string) => ({
    matches: homeScreen && q.includes('standalone'),
  })) as typeof window.matchMedia;
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  supported = true;
});

describe('platform', () => {
  it('tells iPhones, Android phones and the rest apart', () => {
    expect(platform(IPHONE)).toBe('ios');
    expect(platform(ANDROID)).toBe('android');
    expect(platform(MAC)).toBe('other');
  });
});

describe('TurnOnNotifications on an iPhone', () => {
  it('shows the home-screen steps, not the button, in a browser tab', () => {
    as(IPHONE);
    supported = false;
    render(<TurnOnNotifications />);
    expect(screen.getByText(/add wishlist to your home screen first/)).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('offers the button once opened from the home screen', () => {
    as(IPHONE, { homeScreen: true });
    render(<TurnOnNotifications />);
    expect(
      screen.getByRole('button', { name: /enable notifications/ }),
    ).toBeTruthy();
    expect(screen.queryByText(/home screen first/)).toBeNull();
  });
});

describe('AndroidInstallTip', () => {
  it('says where to add it on an Android phone', () => {
    as(ANDROID);
    render(<AndroidInstallTip />);
    expect(screen.getByText(/add wishlist to your home screen/)).toBeTruthy();
  });

  it('says nothing once it’s on the home screen', () => {
    as(ANDROID, { homeScreen: true });
    const { container } = render(<AndroidInstallTip />);
    expect(container.textContent).toBe('');
  });

  it('says nothing on other phones', () => {
    as(IPHONE);
    const { container } = render(<AndroidInstallTip />);
    expect(container.textContent).toBe('');
  });
});
