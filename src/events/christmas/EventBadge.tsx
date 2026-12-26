import { useLayoutEffect, useRef } from 'react';
import type { FC } from 'react';
import { cn } from '@/utils';
import { PushPin } from '@/components/PushPin';

type Props = {
  /** Days in the countdown, e.g. 29 */
  days: number;
  /** The catch-up week: a red band in place of the day count */
  lastChance?: boolean;
  /** Open big in the middle of the screen, then settle into its place */
  flyIn?: boolean;
  className?: string;
};

/**
 * Starts the sign centered and filling the screen, holds a beat, then glides
 * it to wherever its classes put it (any translate, scale and rotate).
 */
function useFlyIn(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const { scale, rotate, transformOrigin } = getComputedStyle(el);
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const parent = (el.offsetParent ?? document.body).getBoundingClientRect();
    const left = parent.left + el.offsetLeft;
    const top = parent.top + el.offsetTop;
    // Scaled around its own center, so the start is simple to place
    const big = Math.min((innerWidth * 0.85) / w, (innerHeight * 0.6) / h);
    const dx = innerWidth / 2 - (left + w / 2);
    const dy = innerHeight / 2 - (top + h / 2);
    const start = {
      transformOrigin: 'center',
      translate: `${dx}px ${dy}px`,
      scale: `${big}`,
      rotate: '-2deg',
    };

    const animation = el.animate(
      [
        { ...start, opacity: 0, scale: `${big * 0.9}`, offset: 0 },
        { ...start, opacity: 1, offset: 0.2, easing: 'linear' },
        { ...start, opacity: 1, offset: 0.45 },
        {
          transformOrigin,
          translate: '0px 0px',
          scale,
          rotate,
          opacity: 1,
        },
      ],
      { duration: 1800, easing: 'cubic-bezier(0.65, 0, 0.35, 1)' },
    );
    return () => animation.cancel();
  }, [enabled]);

  return ref;
}

/** The "Doodlemas" sticker, with how many days of doodles it runs */
const EventBadge: FC<Props> = ({
  days,
  lastChance = false,
  flyIn = false,
  className,
}) => {
  const ref = useFlyIn(flyIn);

  return (
    <div
      ref={ref}
      role="img"
      aria-label={
        lastChance
          ? 'Doodlemas, last chance'
          : `Doodlemas, ${days} days of doodles`
      }
      className={cn(
        'relative flex flex-col items-center px-5 pt-4 pb-3 bg-white border-[2.5px] border-ink rounded-[20px_14px_22px_16px/16px_22px_14px_20px] -rotate-2',
        flyIn ? 'z-20' : 'animate-drop [--tilt:-2deg]',
        className,
      )}
    >
      <PushPin
        color={'var(--color-xmas-red)'}
        lean={16}
        className="absolute z-10 -top-[23px] left-1/2 -ml-4"
      />
      <span className="font-accent font-bold text-[46px] leading-[0.8]">
        doodle
      </span>
      <span className="font-accent font-bold text-[46px] leading-[0.8] text-xmas-red">
        mas
      </span>
      {lastChance ? (
        <span className="mt-2 -mx-8 px-5 py-1 bg-xmas-red border-[2.5px] border-ink rounded-[4px] -rotate-3 font-accent font-bold text-[28px] leading-none text-white whitespace-nowrap">
          last chance!
        </span>
      ) : (
        <span className="mt-1.5 text-base tracking-[2px] uppercase text-xmas-green">
          {days} days of doodles
        </span>
      )}
    </div>
  );
};

export default EventBadge;
