import { describe, expect, it } from 'vitest';
import { demoDuration, demoFrame } from '../demoScript';
import { placeSticker } from '../stickers';

const eyes = { kind: 'googly-eyes', size: 30 } as const;
const bubble = { kind: 'bubble', size: 45, maxChars: 4 } as const;

describe('the sticker demo', () => {
  it('starts with nothing on the page and the button to add it', () => {
    const frame = demoFrame(eyes, 0.5);
    expect(frame.placed).toBeNull();
    expect(frame.selected).toBe(false);
    expect(frame.step).toBe(0);
  });

  it('taps the button, sticks it on and picks it up', () => {
    const frame = demoFrame(eyes, 1.1);
    expect(frame.pressing).toBe('add');
    expect(frame.placed).toEqual(placeSticker(eyes));
    expect(frame.selected).toBe(true);
  });

  it('drags the corner to grow it, the finger riding the handle', () => {
    const before = demoFrame(eyes, 2).placed!;
    const during = demoFrame(eyes, 2.6);
    const after = demoFrame(eyes, 3.2).placed!;
    expect(during.finger.down).toBe(true);
    expect(during.step).toBe(1);
    expect(after.width).toBeGreaterThan(before.width);
    // Grown from its top-left corner, as the real handle does
    expect(after.x).toBeCloseTo(before.x);
  });

  it('puts it down with the check, and the finger leaves', () => {
    const end = demoFrame(eyes, demoDuration(eyes) - 0.1);
    expect(end.placed).not.toBeNull();
    expect(end.selected).toBe(false);
    expect(end.finger.shown).toBe(false);
    expect(end.step).toBe(3);
  });

  it('types into a word bubble, no more than it holds, then flips it', () => {
    expect(demoFrame(bubble, 4).placed!.text).toBe('');
    const typed = demoFrame(bubble, 5.5).placed!;
    expect(typed.text).toBe('ho h');
    expect(typed.flipped).toBe(false);
    expect(demoFrame(bubble, 6).placed!.flipped).toBe(true);
  });
});
