import {
  PLAYER_SCALE,
  bubbleMaxChars,
  clampSticker,
  placeSticker,
  stickerHeight,
} from './stickers';
import type { PlacedSticker, PromptSticker } from './stickers';
import { Config } from '@/config/Config';

/**
 * The how-to demo for the day's sticker, as a script: where a finger is at
 * any moment of the loop and what it's done to the sticker by then. Pure, so
 * the demo just plays it frame by frame.
 */

/** How wide the demo's canvas is, in CSS px; the toolbar sits under it */
export const DEMO_SIZE = 200;
const TOOLBAR_Y = DEMO_SIZE + 32;
/** The toolbar's slots, by their middles (40px buttons, 4px apart) */
export const SLOTS = { input: 34, second: 92, third: 136, fourth: 180 };

/** Where the finger is, in px from the demo's top-left, and whether it's pressing */
export type Finger = { x: number; y: number; down: boolean; shown: boolean };

/** The buttons a finger can press in the demo */
export type DemoTarget = 'add' | 'input' | 'action' | 'done';

export type DemoFrame = {
  finger: Finger;
  /** The button being pressed right now, if any */
  pressing: DemoTarget | null;
  placed: PlacedSticker | null;
  /** Picked up: dashed outline and corner handle, controls in the toolbar */
  selected: boolean;
  /** Which of the steps it's showing (0-based) */
  step: number;
};

type Tap = { at: number; target: DemoTarget };

/** Every step's timing, in seconds into the loop */
type Script = {
  duration: number;
  taps: Array<Tap>;
  /** The corner's drag */
  resize: { from: number; to: number };
  /** Typing into the bubble (word bubbles only) */
  typing?: { from: number; to: number };
  /** When each step starts */
  steps: Array<number>;
};

const PRESS = 0.18;
// How far the demo grows the sticker, within what a player may
const GROW = Math.min(1.4, PLAYER_SCALE.max);
/** What the demo's bubble says, cut to what the day's bubble holds */
const WORDS = 'ho ho ho!';

const GOOGLY: Script = {
  duration: 7.2,
  taps: [
    { at: 1, target: 'add' },
    { at: 4, target: 'action' },
    { at: 4.5, target: 'action' },
    { at: 5.5, target: 'done' },
  ],
  resize: { from: 2.1, to: 3.1 },
  steps: [0, 1.25, 3.25, 4.85],
};

const BUBBLE: Script = {
  duration: 8.2,
  taps: [
    { at: 1, target: 'add' },
    { at: 3.9, target: 'input' },
    { at: 5.8, target: 'action' },
    { at: 6.6, target: 'done' },
  ],
  resize: { from: 2.1, to: 3.1 },
  typing: { from: 4.1, to: 5.1 },
  steps: [0, 1.25, 3.25, 5.95],
};

export const demoDuration = (sticker: PromptSticker) =>
  scriptFor(sticker).duration;

/** When the googly eyes get a shake, so the demo can flick their pupils */
export const wobbleTimes = (sticker: PromptSticker) =>
  sticker.kind === 'googly-eyes'
    ? GOOGLY.taps.filter((tap) => tap.target === 'action').map((tap) => tap.at)
    : [];

const scriptFor = (sticker: PromptSticker) =>
  sticker.kind === 'bubble' ? BUBBLE : GOOGLY;

const ease = (p: number) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
const progress = (t: number, from: number, to: number) =>
  Math.min(1, Math.max(0, (t - from) / (to - from)));
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;

/** Which toolbar slot each button sits in */
const SLOT_OF: Record<DemoTarget, keyof typeof SLOTS> = {
  add: 'third',
  input: 'input',
  action: 'second',
  done: 'fourth',
};

/** The corner handle's middle, in px */
function handleOf(placed: PlacedSticker) {
  const scale = DEMO_SIZE / Config.CANVAS_WIDTH;
  return {
    x: (placed.x + placed.width) * scale,
    y: (placed.y + stickerHeight(placed)) * scale,
  };
}

/** The sticker at t: stuck on, grown by the corner, then written on and flipped */
function stickerAt(sticker: PromptSticker, script: Script, t: number) {
  const placedAt = script.taps[0].at + PRESS / 2;
  if (t < placedAt) return null;
  const start = placeSticker(sticker);
  const grown = progress(t, script.resize.from, script.resize.to);
  let placed = clampSticker(
    { ...start, width: lerp(start.width, start.width * GROW, ease(grown)) },
    sticker,
  );
  if (script.typing) {
    const words = WORDS.slice(0, bubbleMaxChars(sticker));
    const typed = progress(t, script.typing.from, script.typing.to);
    const flipAt = script.taps.find((tap) => tap.target === 'action')!.at;
    placed = {
      ...placed,
      text: words.slice(0, Math.round(typed * words.length)),
      flipped: t >= flipAt + PRESS / 2,
    };
  }
  return placed;
}

/** Everything in the demo at t seconds into its loop */
export function demoFrame(sticker: PromptSticker, t: number): DemoFrame {
  const script = scriptFor(sticker);
  const placed = stickerAt(sticker, script, t);
  const [add, ...rest] = script.taps;
  const done = script.taps[script.taps.length - 1];

  // The finger rests on each button it taps, and rides the corner while it
  // drags it; in between, it glides from one stop to the next
  type Stop = { at: number; x: number; y: number };
  const toolbar = (tap: Tap): Stop => ({
    at: tap.at,
    x: SLOTS[SLOT_OF[tap.target]],
    y: TOOLBAR_Y,
  });
  const offstage = { x: DEMO_SIZE - 10, y: TOOLBAR_Y + 60 };
  const route: Array<Stop> = [
    { at: 0.1, ...offstage },
    toolbar(add),
    { at: script.resize.from, ...handleOf(placeSticker(sticker)) },
    {
      at: script.resize.to,
      ...handleOf(stickerAt(sticker, script, script.resize.to)!),
    },
    ...rest.map(toolbar),
    { at: done.at + 1, ...offstage },
  ];

  const dragging = !!placed && t >= script.resize.from && t <= script.resize.to;
  let finger: { x: number; y: number };
  if (dragging) {
    finger = handleOf(placed);
  } else {
    const next = route.findIndex((stop) => stop.at > t);
    if (next <= 0) {
      finger = next === 0 ? route[0] : route[route.length - 1];
    } else {
      const from = route[next - 1];
      const to = route[next];
      // It sets off a beat after one stop and arrives a beat before the next
      const p = ease(progress(t, from.at + 0.2, to.at - 0.1));
      finger = { x: lerp(from.x, to.x, p), y: lerp(from.y, to.y, p) };
    }
  }

  const pressed = script.taps.find((tap) => t >= tap.at && t < tap.at + PRESS);
  const selected = !!placed && t < done.at + PRESS / 2;
  const step = script.steps.filter((at) => t >= at).length - 1;

  return {
    finger: {
      x: finger.x,
      y: finger.y,
      down: !!pressed || dragging,
      shown: t > 0.1 && t < done.at + 0.9,
    },
    pressing: pressed?.target ?? null,
    placed,
    selected,
    step,
  };
}
