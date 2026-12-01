import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import JoinScreen from '../JoinScreen';
import { useMiniFriends } from '../api';
import { user } from './players';
import type { User } from '@/api/Api';

const join = vi.fn();
vi.mock('../api', () => ({
  useMiniFriends: vi.fn(),
  useJoinMini: () => ({ mutate: join, isPending: false, isError: false }),
}));
vi.mock('@/pages/profile/components/profile-icons/UserProfileIcon', () => ({
  UserProfileIcon: ({ user: u }: { user: User }) => (
    <i data-testid="face">{u.id}</i>
  ),
}));

const friendsAre = (friends: Array<User>) =>
  vi.mocked(useMiniFriends).mockReturnValue({
    isPending: false,
    isError: false,
    data: { friends },
  } as unknown as ReturnType<typeof useMiniFriends>);

afterEach(cleanup);

describe('JoinScreen', () => {
  it("shows the friends who've joined, by face and name", () => {
    friendsAre([user('ann'), user('bo')]);
    render(<JoinScreen />);
    expect(
      screen.getAllByTestId('face').map((face) => face.textContent),
    ).toEqual(['ann', 'bo']);
    expect(screen.getByText('bo', { selector: 'span' })).toBeTruthy();
  });

  it('invites you to be first when no friends are in', () => {
    friendsAre([]);
    render(<JoinScreen />);
    expect(
      screen.getByText('none of your friends are in yet — be the first.'),
    ).toBeTruthy();
  });

  it('joins on the button', () => {
    friendsAre([]);
    render(<JoinScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'join late edition' }));
    expect(join).toHaveBeenCalled();
  });
});
