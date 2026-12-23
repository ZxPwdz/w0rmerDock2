import { describe, expect, it } from 'vitest';
import { findSlices } from './skin';

/** Paints a picture from a function of x and y that returns [r, g, b, a]. */
function paint(width: number, height: number, colour: (x: number, y: number) => number[]) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) pixels.set(colour(x, y), (y * width + x) * 4);
  return pixels;
}

describe('finding the corners of a skin', () => {
  it('keeps the frame, and lets a light that fades along the bar stretch', () => {
    const slices = findSlices(paint(900, 90, (x, y) => {
      if (x < 6 || x >= 894 || y < 6 || y >= 84) return [40, 40, 40, 255];
      const light = 255 * Math.sin((Math.PI * x) / 900);
      return [y < 8 ? light : 10, 10, 10, 255];
    }), 900, 90);
    for (const side of Object.values(slices)) expect(side).toBeGreaterThanOrEqual(6);
    expect(slices.left).toBeLessThan(20);
    expect(slices.right).toBeLessThan(20);
    expect(slices.top).toBeLessThan(20);
  });

  it('keeps a name tag on the left whole, without widening the right side', () => {
    const slices = findSlices(paint(1400, 100, (x, y) =>
      y < 14 && x > 40 && x < 220 && x % 9 < 4 ? [255, 0, 255, 255] : [12, 12, 12, 255]), 1400, 100);
    expect(slices.left).toBeGreaterThanOrEqual(219);
    expect(slices.right).toBeLessThan(10);
  });

  it('always leaves something in the middle to stretch', () => {
    const noise = paint(200, 60, (x, y) => [(x * 97 + y * 31) % 255, 0, 0, 255]);
    const s = findSlices(noise, 200, 60);
    expect(s.left + s.right).toBeLessThan(200);
    expect(s.top + s.bottom).toBeLessThan(60);
  });
});
