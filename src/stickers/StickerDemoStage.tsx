import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  DEMO_SIZE,
  SLOTS,
  demoDuration,
  demoFrame,
  wobbleTimes,
} from './demoScript';
import { flick, loosePupil, stepPupil } from './googly';
import { loadStickerFonts, paintSticker } from './paint';
import { markStickerDemoSeen } from './stickerDemo';
import { STICKERS, stickerHeight } from './stickers';
import type { DemoFrame, DemoTarget } from './demoScript';
import type { Pupil } from './googly';
import type { PromptSticker } from './stickers';
import type { FC, ReactNode } from 'react';
import type { StageComponent } from '@/animations/types';
import { PagedStage } from '@/animations/PagedStage';
import { useStageHost } from '@/animations/StageHost';
import { useStageExit } from '@/animations/completed/useStageExit';
import {
  BubbleIcon,
  CheckIcon,
  EraserIcon,
  FlipIcon,
  GooglyEyesIcon,
  TrashIcon,
} from '@/components/icons';
import { Config } from '@/config/Config';
import { cn } from '@/utils';

const W = Config.CANVAS_WIDTH;
const H = Config.CANVAS_HEIGHT;
// Canvas pixels per drawing unit: sharp on any screen
const RES = 3;
const PENCILS = ['#e5483b', '#3f7d4e', '#f2b84b'];
// Still, partway through, for anyone who'd rather nothing moved: stuck on,
// picked up, a little bigger
const STILL_AT = 2.8;

const reducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Seconds into the demo's loop, ticking every frame, and the googly eyes'
 * pupils rolling about in step with it
 */
function useDemoClock(sticker: PromptSticker) {
  const [t, setT] = useState(STILL_AT);
  const pupils = useRef<Array<Pupil>>([loosePupil(), loosePupil()]);

  useEffect(() => {
    if (reducedMotion()) return;
    const duration = demoDuration(sticker);
    const wobbles = wobbleTimes(sticker);
    let started: number | null = null;
    let last = 0;
    let frame = requestAnimationFrame(function tick(now) {
      started ??= now;
      const loop = ((now - started) / 1000) % duration;
      const dt = Math.min(0.05, loop - last);
      if (loop < last) {
        // Round again: fresh eyes, dropped in anywhere
        pupils.current = [loosePupil(), loosePupil()];
      } else {
        const shaken = wobbles.some((at) => last < at && loop >= at);
        pupils.current = pupils.current.map((pupil) =>
          stepPupil(shaken ? flick(pupil) : pupil, dt),
        );
      }
      last = loop;
      setT(loop);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [sticker]);

  return { t, pupils };
}

/** A toolbar button in the demo: just a picture of one, pressed when the finger taps it */
const Tool: FC<{
  at: number;
  pressing: boolean;
  flash?: boolean;
  children: ReactNode;
}> = ({ at, pressing, flash, children }) => (
  <span
    className={cn(
      'absolute top-[212px] grid place-items-center size-10 -ml-5 border-2 border-ink rounded-sketch-alt shadow-pencil-sm transition-[scale,rotate] duration-150',
      pressing ? 'scale-85 -rotate-6 bg-me' : 'bg-white',
      flash && !pressing && 'animate-flash',
    )}
    style={{ left: at }}
  >
    {children}
  </span>
);

/** The toolbar under the demo's canvas: pencils and the sticker's button, or its controls */
const Toolbar: FC<{ sticker: PromptSticker; frame: DemoFrame }> = ({
  sticker,
  frame,
}) => {
  const press = (target: DemoTarget) => frame.pressing === target;
  const { placed } = frame;

  if (!frame.selected) {
    return (
      <>
        {PENCILS.map((color, i) => (
          <span
            key={color}
            className="absolute top-[218px] size-7 border-2 border-ink rounded-full"
            style={{ left: 2 + i * 32, backgroundColor: color }}
          />
        ))}
        <Tool at={SLOTS.third} pressing={press('add')} flash={!placed}>
          {sticker.kind === 'bubble' ? <BubbleIcon /> : <GooglyEyesIcon />}
        </Tool>
        <Tool at={SLOTS.fourth} pressing={false}>
          <EraserIcon />
        </Tool>
      </>
    );
  }

  return (
    <>
      {placed?.kind === 'bubble' && (
        <span
          className={cn(
            'absolute left-0 top-[212px] flex items-center w-[68px] h-10 px-1.5 font-accent text-base bg-white border-2 border-ink rounded-sketch-alt shadow-pencil-sm overflow-hidden whitespace-nowrap',
            press('input') && 'bg-butter/30',
          )}
        >
          {placed.text}
          <span className="w-0.5 h-5 ml-px bg-ink animate-pulse" />
        </span>
      )}
      <Tool at={SLOTS.second} pressing={press('action')}>
        {sticker.kind === 'bubble' ? <FlipIcon /> : <GooglyEyesIcon />}
      </Tool>
      <Tool at={SLOTS.third} pressing={false}>
        <TrashIcon />
      </Tool>
      <Tool at={SLOTS.fourth} pressing={press('done')}>
        <CheckIcon />
      </Tool>
    </>
  );
};

/** What to do, in order, with the one being shown picked out */
const Steps: FC<{ sticker: PromptSticker; current: number }> = ({
  sticker,
  current,
}) => {
  const { label } = STICKERS[sticker.kind];
  const steps =
    sticker.kind === 'bubble'
      ? [
          `tap the ${label} button`,
          'drag it about, or its corner to resize',
          'type what it says; flip it to face the other way',
          'tap ✓ when it looks right',
        ]
      : [
          `tap the ${label} button`,
          'drag them about, or the corner to resize',
          'tap them (or the wobble button) for a shake',
          "tap ✓ when they're just right",
        ];
  return (
    <ol className="flex flex-col gap-0.5 w-full text-left leading-snug list-decimal pl-5">
      {steps.map((step, i) => (
        <li
          key={step}
          className={cn(
            'transition-colors duration-200',
            current < 0 || i === current ? 'text-ink' : 'text-pencil/60',
          )}
        >
          {step}
        </li>
      ))}
    </ol>
  );
};

/** A little desk playing someone sticking the day's sticker on, on a loop */
const StickerDemo: FC<{ sticker: PromptSticker }> = ({ sticker }) => {
  const { t, pupils } = useDemoClock(sticker);
  const frame = demoFrame(sticker, t);
  const { placed, finger } = frame;
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const paint = () => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    if (!placed) return;
    ctx.setTransform(RES, 0, 0, RES, 0, 0);
    paintSticker(ctx, placed, {
      pupils: pupils.current,
      placeholder: frame.selected ? '...' : undefined,
    });
  };
  useLayoutEffect(paint);
  // Again once the bubble's font is in, for the still demo
  const paintRef = useRef(paint);
  paintRef.current = paint;
  useEffect(() => {
    loadStickerFonts().then(() => paintRef.current());
  }, []);

  const scale = DEMO_SIZE / W;
  return (
    <span className="flex flex-col items-center gap-4">
      <span
        aria-hidden="true"
        className="relative block"
        style={{ width: DEMO_SIZE, height: DEMO_SIZE + 52 }}
      >
        <span
          className="absolute inset-x-0 top-0 block overflow-hidden bg-paper border-2 border-ink rounded-sketch shadow-pencil-sm"
          style={{ height: DEMO_SIZE }}
        >
          {/* Something to stick them on */}
          <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full">
            <g
              fill="none"
              stroke="#2b2a33"
              strokeWidth={9}
              strokeLinecap="round"
            >
              <path d="M185 70c75 0 120 50 120 120s-45 125-120 125S65 260 65 190 110 70 185 70z" />
              <path d="M140 250q45 30 90 0" />
            </g>
          </svg>
          <canvas
            ref={canvasRef}
            width={W * RES}
            height={H * RES}
            className="absolute inset-0 size-full"
          />
          {placed && frame.selected && (
            <span
              className="absolute border-2 border-dashed border-ink/60 rounded-md"
              style={{
                left: placed.x * scale - 4,
                top: placed.y * scale - 4,
                width: placed.width * scale + 8,
                height: stickerHeight(placed) * scale + 8,
              }}
            >
              <span className="absolute -right-2 -bottom-2 size-4 bg-white border-2 border-ink rounded-full" />
            </span>
          )}
        </span>
        <Toolbar sticker={sticker} frame={frame} />
        {/* The finger doing it all */}
        <span
          className={cn(
            'absolute size-7 -ml-3.5 -mt-3.5 rounded-full bg-ink/25 border-2 border-ink/70 transition-[opacity,scale] duration-150',
            finger.down && 'scale-75 bg-ink/40',
            !finger.shown && 'opacity-0',
          )}
          style={{ left: finger.x, top: finger.y }}
        />
      </span>
      {/* Everyone gets the steps, the moving picture or not */}
      <Steps sticker={sticker} current={reducedMotion() ? -1 : frame.step} />
    </span>
  );
};

/** How to use the day's sticker, shown the first time its prompt's desk opens */
export const StickerDemoStage: StageComponent<'stickerDemo'> = ({
  payload,
  onDone,
}) => {
  const { preview } = useStageHost();
  const { leaving, exit } = useStageExit(onDone);
  const { sticker, day } = payload;
  const { label } = STICKERS[sticker.kind];

  useEffect(() => {
    if (!preview) markStickerDemoSeen(day);
  }, [preview, day]);

  return (
    <PagedStage
      eyebrow="today's sticker"
      modal
      leaving={leaving}
      onClose={exit}
      pages={[
        {
          id: 'sticker',
          art: <StickerDemo sticker={sticker} />,
          title: `use the ${label}`,
          body: (
            <p className="text-pencil leading-snug">
              Today's doodle can't be pinned until it has the {label}.
            </p>
          ),
        },
      ]}
    />
  );
};

export default StickerDemoStage;
