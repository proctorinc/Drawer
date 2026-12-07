import { describe, expect, it } from 'vitest';
import { isCalm } from '../Cover';

/** A picture of one color on top (its top half) over another */
const picture = (
  top: [number, number, number],
  bottom: [number, number, number] = top,
) => {
  const width = 24;
  const height = 15;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [r, g, b] = y < height / 2 ? top : bottom;
      data.set([r, g, b, 255], (y * width + x) * 4);
    }
  return { data, width, height, colorSpace: 'srgb' } as ImageData;
};

describe('isCalm', () => {
  it('is a picture in the page’s own pinks', () => {
    expect(isCalm(picture([0xe9, 0xc3, 0xc0]), true)).toBe(true);
    expect(isCalm(picture([0xef, 0xd9, 0xcf]), false)).toBe(true);
  });

  it('is not a dark or bright sky', () => {
    expect(isCalm(picture([0x33, 0x3a, 0x5d]), true)).toBe(false);
    expect(isCalm(picture([0xaf, 0xc5, 0xcd]), true)).toBe(false);
  });

  it('only looks at the top, where the bar sits', () => {
    expect(isCalm(picture([0xef, 0xd9, 0xcf], [0x20, 0x20, 0x40]), true)).toBe(
      true,
    );
    expect(isCalm(picture([0x20, 0x20, 0x40], [0xef, 0xd9, 0xcf]), true)).toBe(
      false,
    );
  });
});
