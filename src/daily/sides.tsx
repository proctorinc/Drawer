import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { FC } from 'react';
import type { DailyPrompt, Side } from '@/api/Api';
import { queryKeys } from '@/api/Api';
import { fetchAPI } from '@/api/apiClient';
import { cn } from '@/utils';

/** How each side of a Grinch day is named and pictured */
export const SIDES: Record<Side, { team: string; face: string }> = {
  santa: { team: 'team santa', face: '/ai/santa.svg' },
  grinch: { team: 'team grinch', face: '/ai/grinch.svg' },
};

/** Santa's side first: the usual prompt, then the Grinch's dark take on it */
export const SIDE_ORDER: Array<Side> = ['santa', 'grinch'];

/** Picks a side for today: joining the Grinch, or sticking with Santa */
export const saveSide = async (side: Side) => {
  const response = await fetchAPI('POST', '/ai/judge/today/pledge', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ joined: side === 'grinch' }),
  });
  if (!response.ok) throw new Error('Failed to pick a side');
};

/**
 * Picks today's side (once: it's final), then refreshes what hangs on it: the
 * prompt and pencils on the desk, and the judge's criteria and intro
 */
export function usePickSide() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: saveSide,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.daily });
      void queryClient.invalidateQueries({
        queryKey: ['ai', 'judge', 'today'],
      });
    },
  });
}

/**
 * On the desk: the side you're drawing for. You pick it once, in the Grinch's
 * intro, and it's final. Nothing on a day without sides, or before you pick.
 */
export const SideBadge: FC<{
  dailyPrompt: DailyPrompt;
  className?: string;
}> = ({ dailyPrompt, className }) => {
  const { sides, side } = dailyPrompt;
  if (!sides || !side) return null;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 border-[1.5px] border-ink rounded-full leading-none',
        side === 'grinch'
          ? 'bg-grinch-tint text-grinch-green'
          : 'bg-white text-xmas-red',
        className,
      )}
    >
      <img
        src={SIDES[side].face}
        alt=""
        className="size-5 rounded-full border border-ink bg-white"
      />
      <b className="font-accent font-bold text-base">{SIDES[side].team}</b>
    </span>
  );
};
