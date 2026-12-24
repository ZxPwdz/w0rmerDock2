import { describe, expect, it } from 'vitest';
import { layoutBar, pull, slotAt, slotX, spring, targetOnBar, wave, waveGrowth } from './layout';

const setup = { plateSize: 52, gap: 10, edge: 'bottom', edgeMargin: 40 } as const;
const look = { padX: 37, padY: 23, skin: '' };
const room = { width: 1920, height: 680, side: 8 };
const bar = (count: number, change = {}) => layoutBar(count, { ...setup, ...change }, look, room);

describe('layout', () => {
  it('has the proportions of w0rmerDock 1', () => {
    const l = bar(22);
    expect(l.bar).toEqual({ x: 246, y: 680 - 40 - 98, width: 1428, height: 98 });
    expect(slotX(l, 1) - slotX(l, 0)).toBe(62);
    // the first icon starts one padding in from the end of the bar
    expect(slotX(l, 0) - 26 - l.bar.x).toBe(37);
  });

  it('leaves room for the hint on an empty dock, whatever the look has at its ends', () => {
    expect(bar(0).bar.width).toBe(330);
    expect(layoutBar(0, setup, { ...look, padX: 110 }, room).bar.width).toBe(456);
  });

  it('puts a skin picture exactly where v1 did', () => {
    const l = layoutBar(22, setup, { ...look, skin: 'dock-jay-pink.png' }, room);
    expect([l.bar.width, l.bar.height]).toEqual([22 * 62 - 10 + 75, 113]);
  });

  it('shrinks to fit instead of running off the screen, which v1 did after 22 icons', () => {
    for (const count of [30, 45, 70]) {
      const l = bar(count);
      expect(l.bar.x).toBeGreaterThanOrEqual(room.side);
      expect(l.bar.width).toBeLessThanOrEqual(room.width - 2 * room.side);
      expect(l.size).toBeLessThan(52);
    }
  });

  it('is as large as it can be, whatever size was wished for', () => {
    const size = (plateSize: number, side: number) => layoutBar(26, { ...setup, plateSize }, look, { ...room, side }).size;
    for (const side of [0, 8, 24, 60]) {
      const most = size(96, side);
      expect(most).toBeGreaterThan(40);
      for (const wished of [80, 70, most + 1, most]) expect(size(wished, side)).toBe(most);
      expect(size(most - 1, side)).toBe(most - 1);
    }
  });

  it('is the same picture when it is half as large', () => {
    const l = bar(12), half = bar(12, { plateSize: 26 });
    expect([half.bar.width, half.bar.height, half.pitch]).toEqual([l.bar.width / 2, l.bar.height / 2, l.pitch / 2]);
  });

  it('hangs from the top edge when asked', () => expect(bar(5, { edge: 'top' }).bar.y).toBe(40));

  it('finds the icon under the mouse, gaps included, and nothing past the ends', () => {
    const l = bar(5);
    for (let i = 0; i < 5; i++) for (const off of [-30, 0, 30]) expect(slotAt(l, slotX(l, i) + off)).toBe(i);
    expect(slotAt(l, slotX(l, 0) - 32)).toBe(-1);
    expect(slotAt(l, slotX(l, 4) + 32)).toBe(-1);
  });
});

describe('wave', () => {
  const l = bar(22);
  const extra = 0.7;
  const mice = Array.from({ length: 60 }, (_, i) => l.bar.x + (l.bar.width * i) / 59);

  it('keeps the icon under the mouse under the mouse', () => {
    for (const mouse of mice) expect(wave(l, mouse, extra).move(mouse)).toBeCloseTo(mouse);
  });

  it('never lets icons overlap or swap places', () => {
    for (const mouse of mice) {
      const w = wave(l, mouse, extra);
      for (let i = 1; i < l.count; i++) {
        const a = slotX(l, i - 1), b = slotX(l, i);
        const space = w.move(b) - w.move(a) - (l.size / 2) * (w.scale(a) + w.scale(b));
        expect(space).toBeGreaterThan(0);
      }
    }
  });

  it('grows the bar no further than announced', () => {
    for (const mouse of mice) {
      const w = wave(l, mouse, extra), most = waveGrowth(l, extra);
      expect(l.bar.x - w.move(l.bar.x)).toBeLessThanOrEqual(most);
      expect(w.move(l.bar.x + l.bar.width) - l.bar.x - l.bar.width).toBeLessThanOrEqual(most);
    }
  });

  it('is full size at the mouse and gone further away', () => {
    const w = wave(l, slotX(l, 10), extra);
    expect(w.scale(slotX(l, 10))).toBeCloseTo(1.7);
    expect(w.scale(slotX(l, 14))).toBe(1);
  });
});

describe('springs', () => {
  it.each([[0], [0.3]])('arrive and stop, at any frame rate (bounce %s)', (bounce) => {
    for (const fps of [20, 60, 240]) {
      const s = spring(0);
      let frames = 0;
      while (pull(s, 100, 1 / fps, 24, bounce) && frames < fps * 5) frames++;
      expect(s.at).toBe(100);
      expect(frames / fps).toBeLessThan(1.2);
    }
  });

  it('follow the same path at 30 and 240 frames a second', () => {
    const slow = spring(0), fast = spring(0);
    for (let i = 0; i < 3; i++) pull(slow, 100, 1 / 30, 24, 0.3);
    for (let i = 0; i < 24; i++) pull(fast, 100, 1 / 240, 24, 0.3);
    expect(slow.at).toBeCloseTo(fast.at, 5);
  });

  it('only overshoot when told to', () => {
    const peak = (bounce: number) => {
      const s = spring(0);
      let most = 0;
      for (let i = 0; i < 200; i++) { pull(s, 100, 1 / 100, 24, bounce); most = Math.max(most, s.at); }
      return most;
    };
    expect(peak(0)).toBeLessThanOrEqual(100);
    expect(peak(0.4)).toBeGreaterThan(103);
  });
});

describe('dragging along the bar', () => {
  // Four other icons and a gap at slot 2: A B _ C D
  const l = bar(5);
  const at = (slot: number, off = 0) => targetOnBar(l, 2, { x: slotX(l, slot) + off * l.pitch, y: l.middle });

  it('leaves the gap alone while the mouse is over it', () => expect(at(2, 0.4)).toEqual({ kind: 'gap', index: 2 }));
  it('offers a folder over the middle of an icon', () => {
    expect(at(0)).toEqual({ kind: 'onto', index: 0 });
    expect(at(1)).toEqual({ kind: 'onto', index: 1 });
    expect(at(3)).toEqual({ kind: 'onto', index: 2 }); // C is the third of the others
    expect(at(4)).toEqual({ kind: 'onto', index: 3 });
  });
  it('moves the gap past an icon at its far side', () => {
    expect(at(1, -0.4)).toEqual({ kind: 'gap', index: 1 });
    expect(at(3, 0.4)).toEqual({ kind: 'gap', index: 3 });
  });
  it('does not move it at the near side, so nothing jumps', () => {
    expect(at(1, 0.4)).toEqual({ kind: 'gap', index: 2 });
    expect(at(3, -0.4)).toEqual({ kind: 'gap', index: 2 });
  });
  it('covers the ends, and knows when the icon is dragged off', () => {
    const y = l.middle;
    expect(targetOnBar(l, 2, { x: l.bar.x - 10, y })).toEqual({ kind: 'gap', index: 0 });
    expect(targetOnBar(l, 2, { x: l.bar.x + l.bar.width + 10, y })).toEqual({ kind: 'gap', index: 4 });
    expect(targetOnBar(l, 2, { x: slotX(l, 2), y: l.bar.y - 100 })).toEqual({ kind: 'away' });
  });
});
