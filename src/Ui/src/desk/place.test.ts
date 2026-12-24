import { describe, expect, test } from 'vitest';
import type { DeskPanel } from '../model/config';
import { freeSpot, GAP, inside, MARGIN, rectOf, resized, sizeOf, snap, usual, WIDTH } from './place';

const room = { width: 1920, height: 1040 };
const box = (x: number, y: number, width = 200, height = 100) => ({ x, y, width, height });
const panel = (more: Partial<DeskPanel> = {}): DeskPanel => ({ id: 'a', kind: 'clock', x: 100, y: 100, size: 1, ...more });

describe('how large a panel is', () => {
  test('every kind is equally wide, and grows with its size', () => {
    for (const kind of ['clock', 'system', 'network', 'drives', 'calendar', 'note'] as const) {
      expect(sizeOf(panel({ kind }), usual).width).toBe(WIDTH);
      expect(sizeOf(panel({ kind, size: 1.5 }), usual)).toEqual({ width: 414, height: Math.round(sizeOf(panel({ kind }), usual).height * 1.5) });
    }
  });

  test('without graphics readings the system panel is a row shorter', () =>
    expect(sizeOf(panel({ kind: 'system' }), { ...usual, graphics: false }).height).toBe(sizeOf(panel({ kind: 'network' }), usual).height));

  test('a note takes the room it needs, within limits', () => {
    const height = (text: number) => sizeOf(panel({ kind: 'note' }), { ...usual, notes: { a: text } }).height;
    expect(height(150) - height(100)).toBe(50);
    expect(height(5000)).toBe(height(2000));
    expect(height(0)).toBe(height(10));
  });
});

describe('staying on the screen', () => {
  test('a panel that is off the screen comes back', () => {
    expect(inside(box(-50, 2000), room)).toMatchObject({ x: 0, y: 940 });
    expect(inside(box(1800, -9), room)).toMatchObject({ x: 1720, y: 0 });
  });
  test('one that is larger than the screen starts in its corner', () => expect(inside(box(30, 30, 3000, 2000), room)).toMatchObject({ x: 0, y: 0 }));
});

describe('snapping', () => {
  test('to the edges, a little inside them or right at them', () => {
    expect(snap(box(MARGIN + 6, MARGIN - 7), [], room)).toMatchObject({ x: MARGIN, y: MARGIN, lines: { x: MARGIN, y: MARGIN } });
    expect(snap(box(1920 - 200 - 3, 1040 - 100 - 4), [], room)).toMatchObject({ x: 1720, y: 940 });
  });
  test('to the middle of the screen', () => expect(snap(box(866, 463), [], room)).toMatchObject({ x: 860, y: 470, lines: { x: 960, y: 520 } }));
  test('in line with another one, however far away', () => expect(snap(box(605, 800), [box(600, 100, 300)], room)).toMatchObject({ x: 600, y: 800, lines: { x: 600, y: undefined } }));
  test('with a gap right below another one', () =>
    expect(snap(box(610, 100 + 100 + GAP + 5), [box(600, 100, 300)], room)).toMatchObject({ y: 100 + 100 + GAP }));
  test('but not with a gap to one that is somewhere else', () => expect(snap(box(1200, 217), [box(600, 100)], room).y).toBe(217));
  test('and not at all in the open', () => expect(snap(box(400, 300), [box(700, 600)], room)).toMatchObject({ x: 400, y: 300, lines: { x: undefined, y: undefined } }));
});

describe('another size', () => {
  test('keeps the corner that is closest to a corner of the screen', () => {
    const before = panel({ x: 1920 - MARGIN - WIDTH, y: MARGIN }), after = resized(before, 1.5, usual, room);
    expect(after.x + sizeOf(after, usual).width).toBe(1920 - MARGIN);
    expect(after.y).toBe(MARGIN);
    const low = resized(panel({ x: 30, y: 880 }), 0.6, usual, room);
    expect(low.x).toBe(30);
    expect(low.y + sizeOf(low, usual).height).toBe(880 + sizeOf(panel(), usual).height);
  });
  test('stays within bounds and on the screen', () => {
    expect(resized(panel(), 9, usual, room).size).toBe(2);
    expect(resized(panel(), 0.1, usual, room).size).toBe(0.6);
    const { x, y } = resized(panel({ x: 0, y: 0 }), 2, usual, { width: 400, height: 200 });
    expect([x, y]).toEqual([0, 0]);
  });
});

describe('a spot for a new panel', () => {
  const place = (kinds: DeskPanel['kind'][], others = [] as ReturnType<typeof box>[], space = room) => {
    const taken = [...others], spots: ReturnType<typeof box>[] = [];
    for (const kind of kinds) {
      const size = sizeOf(panel({ kind }), usual), at = { ...freeSpot(size, taken, space), ...size };
      spots.push(at);
      taken.push(at);
    }
    return spots;
  };
  const apart = (list: ReturnType<typeof box>[]) => list.every((a, i) => list.slice(i + 1).every((b) =>
    a.x >= b.x + b.width || b.x >= a.x + a.width || a.y >= b.y + b.height || b.y >= a.y + a.height));

  test('starts at the top right and goes down', () => {
    const [clock, system] = place(['clock', 'system']);
    expect(clock).toMatchObject({ x: 1920 - MARGIN - WIDTH, y: MARGIN });
    expect(system).toMatchObject({ x: clock.x, y: clock.y + clock.height + GAP });
  });
  test('all kinds together never lie on each other or under the dock', () => {
    const dock = box(400, 880, 1120, 160);
    const all = place(['clock', 'system', 'network', 'drives', 'calendar', 'note', 'note', 'calendar'], [dock]);
    expect(apart([dock, ...all])).toBe(true);
    expect(all.every((r) => r.y + r.height <= room.height - MARGIN && r.x >= MARGIN)).toBe(true);
  });
  test('takes a gap between others if it fits', () => {
    const { height } = sizeOf(panel(), usual), x = 1920 - MARGIN - WIDTH;
    const above = box(x, MARGIN, WIDTH, 100), below = box(x, MARGIN + 100 + 2 * GAP + height, WIDTH, 300);
    expect(freeSpot({ width: WIDTH, height }, [above, below], room)).toEqual({ x, y: MARGIN + 100 + GAP });
  });
  test('with a full screen it still ends up on it', () => {
    const at = freeSpot({ width: WIDTH, height: 300 }, [box(0, 0, 1920, 1040)], room);
    expect(at.x).toBeGreaterThan(1500);
    expect(at.y).toBeGreaterThanOrEqual(0);
  });
  test('counts a panel as it lies on the screen', () => expect(rectOf(panel({ size: 2 }), usual)).toMatchObject({ x: 100, y: 100, width: 552 }));
});
