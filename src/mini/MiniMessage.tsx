import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTriangleExclamation } from '@fortawesome/free-solid-svg-icons';
import { GridLoader } from './ui';
import type { FC, ReactNode } from 'react';

/** Something that broke, or a puzzle that isn't there: a line of small print */
export const MiniMessage: FC<{ children: ReactNode; error?: boolean }> = ({
  children,
  error,
}) =>
  error ? (
    <p className="flex items-center gap-2 text-coral">
      <FontAwesomeIcon icon={faTriangleExclamation} />
      {children}
    </p>
  ) : (
    <p className="text-pencil">{children}</p>
  );

/** Loading, in the middle of whatever room there is */
export const MiniLoading: FC<{ label?: string }> = ({ label }) => (
  <div className="flex flex-1 items-center justify-center w-full min-h-32">
    <GridLoader label={label} />
  </div>
);
