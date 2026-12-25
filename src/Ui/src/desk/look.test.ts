import { describe, expect, test } from 'vitest';
import { rgb } from '../surface/renderer';
import { completeTheme, type Theme } from '../theme/theme';
import { deskLook, inkOn, isBright, luma } from './look';

const look = (more: Partial<Theme>) => deskLook(completeTheme({ id: 'a', ...more }));
const bright = (hex: string) => luma(...(rgb(hex) as [number, number, number]));
const ink = (...args: Parameters<typeof inkOn>) => inkOn(...args) as Record<string, string>;
const accents = ['#ff0000', '#0000ff', '#00f0ff', '#ffffff', '#000000', '#cfe4ff', '#ffab12', '#2f6df0'];

describe('ink', () => {
  test('is dark on a bright body and bright on a dark one', () => {
    const light = look({ fillTop: '#f7f8fb', fillBottom: '#e2e6ee' }), dark = look({ fillTop: '#141417', fillBottom: '#08080a' });
    expect([isBright(light, 0), isBright(dark, 1)]).toEqual([true, false]);
    expect(bright(ink(light, true)['--ink'])).toBeLessThan(0.4);
    expect(bright(ink(dark, false)['--ink'])).toBeGreaterThan(0.6);
  });

  test("is the look's own colour where that can be read", () => {
    const green = look({ textColor: '#c9ffd6' });
    expect(ink(green, false)['--ink']).toBe('#c9ffd6');
    expect(ink(green, true)['--ink']).not.toBe('#c9ffd6');
  });

  test('on glass goes by what has been painted, and does not flicker at the limit', () => {
    const glass = look({ material: 'glass', fillTop: '#ffffff', fillBottom: '#ffffff' });
    expect([0.2, 0.55, 0.8].map((painted) => isBright(glass, painted))).toEqual([false, false, true]);
    expect(isBright(glass, 0.55, true)).toBe(true);
  });

  test('in the accent can be read on every ground', () => {
    for (const accent of accents) {
      const worn = look({ accent });
      expect(bright(ink(worn, true)['--tint']), accent).toBeLessThan(0.45);
      expect(bright(ink(worn, false)['--tint']), accent).toBeGreaterThan(0.5);
      expect(bright(ink(worn, false, true)['--tint']), accent).toBeGreaterThan(0.68);
    }
  });

  test('on something filled with the accent stands out as well', () => {
    for (const accent of accents) {
      for (const dark of [true, false]) {
        const { '--fill': fill, '--on-fill': on } = ink(look({ accent }), dark);
        expect(Math.abs(bright(fill) - bright(on)), `${accent} ${dark}`).toBeGreaterThan(0.35);
      }
    }
  });
});

test('the frame stands still', () => {
  const { cycle, runner, scan, pulse, embers, rain, electric } = look({ cycle: 9, runner: 1, scan: 1, pulse: 1, embers: 1, rain: 1, electric: 1 });
  expect([cycle, runner, scan, pulse, embers, rain, electric]).toEqual([0, 0, 0, 0, 0, 0, 0]);
});
