import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { TimeBar, scaleFor } from '../checks';

afterEach(cleanup);

/** How far along the bar's end tick sits, as a percentage */
const end = () => {
  const ticks = screen.getByRole('img').querySelectorAll('.w-0\\.5');
  return parseFloat((ticks[ticks.length - 1] as HTMLElement).style.left);
};

describe('scaleFor', () => {
  it('fits everyone when the times are close', () => {
    expect(scaleFor([30, 45, 60, 52])).toBe(60);
  });

  it("isn't stretched by one very slow solve", () => {
    // Median 45: the 20-minute solve runs off the end instead
    expect(scaleFor([30, 40, 45, 50, 1200])).toBe(50);
  });

  it('has something to divide by with no solves', () => {
    expect(scaleFor([])).toBe(1);
  });
});

describe('TimeBar', () => {
  it('draws a solve as a share of the shared scale', () => {
    render(<TimeBar seconds={30} checks={[]} scale={60} />);
    expect(end()).toBe(50);
  });

  it('runs an overlong solve to the end, with a break and its checks squeezed after it', () => {
    render(<TimeBar seconds={600} checks={[20, 300]} scale={60} />);
    expect(end()).toBe(100);
    expect(
      screen.getByRole('img').querySelector('.border-dashed'),
    ).toBeTruthy();
    const marks = [
      ...screen.getByRole('img').querySelectorAll<HTMLElement>('.bg-coral'),
    ].map((mark) => parseFloat(mark.style.left));
    // 0:20 sits to scale (a third of 60); 5:00 falls in the squeezed tail past the break
    expect(marks[0]).toBeCloseTo(33.3, 0);
    expect(marks[1]).toBeGreaterThan(86);
    expect(marks[1]).toBeLessThan(100);
  });
});
