import type { User } from '@/api/Api';
import type { MiniTime } from '../types';

// Fixture players for the friends tests

export const user = (id: string) => ({ id, username: id }) as User;

export const time = (
  id: string,
  seconds: number,
  checks: Array<number> = [],
  assisted = false,
): MiniTime => ({
  user: user(id),
  seconds,
  checks,
  assisted,
  solvedAt: '2026-11-30T10:00:00Z',
});
