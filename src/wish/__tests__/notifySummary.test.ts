import { describe, expect, it } from 'vitest';
import { notifySummary } from '../Notify';

const all = { bought: true, added: true, questions: true };
const said = (on: Partial<typeof all>, role: 'admin' | 'giver' = 'admin') =>
  notifySummary(
    { on: { bought: false, added: false, questions: false, ...on }, can: all },
    role,
  );

describe('notifySummary', () => {
  it('fits on one line', () => {
    expect(said(all)).toBe('bought, new, & questions');
    expect(said({ bought: true, added: true })).toBe('bought & new items');
    expect(said({ bought: true, questions: true })).toBe('bought & questions');
    expect(said({ added: true, questions: true }, 'giver')).toBe('new & answers');
    expect(said({ bought: true })).toBe('bought items');
    expect(said({ added: true })).toBe('new items');
    expect(said({ questions: true })).toBe('questions');
    expect(said({})).toBe('off');
  });
});
