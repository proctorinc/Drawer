import type { ComponentProps, FC } from 'react';
import { UserProfileIcon } from '@/pages/profile/components/profile-icons/UserProfileIcon';

/**
 * A player's Doodle profile pic, just to show who it is: Late Edition is its own thing,
 * so tapping it doesn't lead off to their doodle profile.
 */
const ProfilePic: FC<
  Pick<ComponentProps<typeof UserProfileIcon>, 'user' | 'size'>
> = ({ user, size }) => (
  <span className="pointer-events-none">
    <UserProfileIcon user={user} size={size} showLevel={false} />
  </span>
);

export default ProfilePic;
