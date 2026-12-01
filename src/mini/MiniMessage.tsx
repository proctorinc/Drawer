import type { FC, ReactNode } from 'react';

/** Loading, a puzzle that isn't there, or something that broke */
export const MiniMessage: FC<{ children: ReactNode; error?: boolean }> = ({
  children,
  error,
}) => <p className={error ? 'text-coral' : 'text-pencil'}>{children}</p>;
