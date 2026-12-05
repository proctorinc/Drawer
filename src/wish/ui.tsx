// Wishlist's small parts, drawn like the Daily Doodle: ink outlines, sketchy corners, the
// pencil shadow only on things you press.
import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faCheck,
  faTriangleExclamation,
} from '@fortawesome/free-solid-svg-icons';
import { MARK } from './brand';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import type { ComponentProps, FC, InputHTMLAttributes, ReactNode } from 'react';
import type { User } from '@/api/Api';
import { UserProfileIcon } from '@/pages/profile/components/profile-icons/UserProfileIcon';
import { cn } from '@/utils';

/** Someone's Doodle profile pic, just to show who it is */
export const Avatar: FC<{
  user: User;
  size?: ComponentProps<typeof UserProfileIcon>['size'];
}> = ({ user, size = 'sm' }) => (
  <span className="pointer-events-none shrink-0">
    <UserProfileIcon user={user} size={size} showLevel={false} />
  </span>
);

/** A few people, overlapping */
export const Avatars: FC<{ users: Array<User>; size?: 'xs' | 'sm' }> = ({
  users,
  size = 'xs',
}) => (
  <span className="flex -space-x-1.5">
    {users.map((user) => (
      <Avatar key={user.id} user={user} size={size} />
    ))}
  </span>
);

/** "ann", "ann & dee", "ann, bo & dee" */
export const names = (users: Array<Pick<User, 'username'>>) => {
  const list = users.map((u) => u.username);
  if (list.length <= 1) return list.join('');
  return `${list.slice(0, -1).join(', ')} & ${list[list.length - 1]}`;
};

export const Loading: FC = () => (
  <div className="flex flex-1 flex-col items-center justify-center gap-2 w-full min-h-48 text-pencil">
    <img src={MARK} alt="" className="size-10 animate-float" />
    loading…
  </div>
);

export const Message: FC<{ children: ReactNode; error?: boolean }> = ({
  children,
  error,
}) =>
  error ? (
    <p className="flex items-center gap-2 text-coral" role="alert">
      <FontAwesomeIcon icon={faTriangleExclamation} />
      {children}
    </p>
  ) : (
    <p className="text-pencil">{children}</p>
  );

/** The small tracked line over a heading */
export const Kicker: FC<{ children: ReactNode; className?: string }> = ({
  children,
  className,
}) => (
  <p className={cn('text-xs tracking-[0.2em] text-pencil', className)}>
    {children}
  </p>
);

/** A section's name, then a rule out to the edge */
export const SectionHead: FC<{ children: ReactNode; aside?: ReactNode }> = ({
  children,
  aside,
}) => (
  <h2 className="flex items-center gap-2.5 font-accent font-bold text-xl leading-none">
    {children}
    <span className="flex-1 border-t-2 border-current" />
    {aside}
  </h2>
);

/**
 * One answer to a question, as a big card you tap: the picked one fills butter. Each is a
 * radio (or, with multi, a checkbox) for screen readers.
 */
export const ChoiceCard: FC<{
  icon: IconDefinition;
  title: ReactNode;
  description?: ReactNode;
  selected: boolean;
  onSelect: () => void;
  /** A little tag beside the title, like "suggested" */
  tag?: string;
  multi?: boolean;
}> = ({ icon, title, description, selected, onSelect, tag, multi }) => (
  <button
    type="button"
    role={multi ? 'checkbox' : 'radio'}
    aria-checked={selected}
    onClick={onSelect}
    className={cn(
      'press flex items-start gap-3.5 w-full p-4 text-left border-2 border-ink rounded-sketch shadow-pencil-sm cursor-pointer transition-colors',
      selected ? 'bg-butter' : 'bg-white hover:bg-butter/25',
    )}
  >
    <span
      className={cn(
        'grid place-items-center shrink-0 size-11 border-2 border-ink rounded-blob text-lg transition-colors',
        selected ? 'bg-white' : 'bg-blush',
      )}
    >
      <FontAwesomeIcon icon={icon} />
    </span>
    <span className="flex flex-col gap-0.5 flex-1 min-w-0">
      <span className="flex items-center gap-2 font-accent font-bold text-2xl leading-none">
        {title}
        {tag && (
          <span className="px-1.5 py-0.5 font-sans font-normal text-xs leading-none tracking-wide bg-sky border-[1.5px] border-ink rounded-full">
            {tag}
          </span>
        )}
      </span>
      {description && (
        <span className="text-pencil leading-snug">{description}</span>
      )}
    </span>
    <span
      aria-hidden="true"
      className={cn(
        'grid place-items-center shrink-0 size-6 mt-1 border-2 border-ink bg-white text-xs',
        multi ? 'rounded-md' : 'rounded-full',
      )}
    >
      {selected && <FontAwesomeIcon icon={faCheck} />}
    </span>
  </button>
);

export const TextField: FC<
  InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; hint?: string }
> = ({ label, hint, className, id, ...props }) => (
  <label htmlFor={id} className="flex flex-col gap-1.5">
    <span className="font-accent font-bold text-xl leading-none">
      {label}
      {hint && (
        <span className="ml-2 font-sans font-normal text-base text-pencil">
          {hint}
        </span>
      )}
    </span>
    <input
      id={id}
      {...props}
      className={cn(
        'w-full px-4 py-3 bg-white border-2 border-ink rounded-sketch-alt text-xl outline-none focus:bg-butter/30 placeholder:text-pencil/60',
        className,
      )}
    />
  </label>
);

/** A small round pressable, for an icon on its own */
export const IconButton: FC<{
  icon: IconDefinition;
  label: string;
  onClick: () => void;
  active?: boolean;
  className?: string;
}> = ({ icon, label, onClick, active, className }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    aria-pressed={active}
    onClick={onClick}
    className={cn(
      'press grid place-items-center shrink-0 size-9 border-2 border-ink rounded-full shadow-pencil-sm cursor-pointer',
      active ? 'bg-butter' : 'bg-white hover:bg-butter/30',
      className,
    )}
  >
    <FontAwesomeIcon icon={icon} />
  </button>
);

/**
 * A thing's picture, straight from the shop. Flat on white in an ink outline; a picture
 * that won't load (the shop moved it, or won't share it) just isn't there.
 */
export const ItemImage: FC<{ src: string; className?: string }> = ({
  src,
  className,
}) => {
  const [broken, setBroken] = useState<string | null>(null);
  if (broken === src) return null;
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      // Some shops refuse pictures shown on other sites when they can tell
      referrerPolicy="no-referrer"
      onError={() => setBroken(src)}
      className={cn(
        'shrink-0 object-contain p-1 bg-white border-2 border-ink rounded-sketch-alt',
        className,
      )}
    />
  );
};
