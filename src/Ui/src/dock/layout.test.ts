import { describe, expect, it } from 'vitest';
import type { GaugeStyle } from '../theme/theme';
import type { Item, WidgetKind } from '../model/config';
import { gaugeStyle, layoutBar, pull, shareOf, slotAt, slotX, spring, targetOnBar, wave, waveGrowth } from './layout';

const setup = { plateSize: 52, gap: 10, edge: 'bottom', edgeMargin: 40 } as const;
const look = { padX: 37, padY: 23, skin: '', logoRoom: 0 };
const room = { width: 1920, height: 680, side: 8 };
const icons = (count: number) => Array<number>(count).fill(1);
const bar = (count: number, change = {}) => layoutBar(icons(count), { ...setup, ...change }, look, room);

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
    expect(layoutBar([], setup, { ...look, padX: 110 }, room).bar.width).toBe(456);
  });

  it('puts a skin picture exactly where v1 did', () => {
    const l = layoutBar(icons(22), setup, { ...look, skin: 'dock-jay-pink.png' }, room);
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
    const size = (plateSize: number, side: number) => layoutBar(icons(26), { ...setup, plateSize }, look, { ...room, side }).size;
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

describe('room for a logo at the left end', () => {
  const withLogo = (count: number, change = {}) => layoutBar(icons(count), { ...setup, ...change }, { ...look, logoRoom: 400 }, room);

  it('makes the bar that much longer, and the icons keep to the rest of it', () => {
    const l = withLogo(8), without = bar(8);
    expect([l.lead, l.bar.width, l.pitch]).toEqual([400, without.bar.width + 400, without.pitch]);
    expect([l.places[0].x - 26 - l.bar.x, l.bar.x + l.bar.width - l.places[7].x - 26]).toEqual([437, 37]);
  });

  it('shrinks along with the icons, and stays on the screen with them', () => {
    const l = withLogo(40);
    expect(l.size).toBeLessThan(52);
    expect(l.lead).toBe(Math.round((400 * l.size) / 52));
    expect(l.bar.width).toBeLessThanOrEqual(1920 - 16);
  });

  it('leaves the hint on an empty dock its place beside the logo', () => expect(withLogo(0).bar.width).toBe(730));

  it('is no place for icons: what is dropped there comes first', () => {
    const l = withLogo(5);
    expect(slotAt(l, l.bar.x + 200)).toBe(-1);
    expect(targetOnBar(l, null, { x: l.bar.x + 200, y: l.middle })).toEqual({ kind: 'gap', index: 0 });
  });

  it('is not needed by a skin picture', () => {
    expect(layoutBar(icons(5), setup, { ...look, skin: 'mine.png', logoRoom: 400 }, room)).toEqual(layoutBar(icons(5), setup, { ...look, skin: 'mine.png' }, room));
  });

  it('keeps a logo that sticks out of the bar on the screen, however close to the edge the bar was wished', () => {
    const away = (edge: 'top' | 'bottom', edgeMargin: number) => {
      const { y, height } = layoutBar(icons(5), { ...setup, edge, edgeMargin }, look, { ...room, sticksOut: 30 }).bar;
      return edge === 'top' ? y : room.height - y - height;
    };
    expect([away('top', 0), away('bottom', 0), away('top', 40), away('bottom', 40)]).toEqual([30, 30, 40, 40]);
  });
});

describe('places of different width', () => {
  const D = shareOf({ id: 'd', kind: 'divider', name: '' }, { gauge: 'plate', skin: '' }), mixed = (shares: number[], change = {}, own?: number) => layoutBar(shares, { ...setup, ...change }, look, room, own);
  const edges = (l: ReturnType<typeof bar>) => l.places.map(({ x, width }) => [x - width / 2, x + width / 2]);

  it('gives a divider a quarter of an icon, with as much space around it as an icon has', () => {
    const l = mixed([1, D, 1, 1, D]), e = edges(l);
    expect(l.places.map((p) => p.width)).toEqual([52, 13, 52, 52, 13]);
    expect(e.slice(1).map(([left], i) => left - e[i][1])).toEqual([10, 10, 10, 10]);
    expect([e[0][0] - l.bar.x, l.bar.x + l.bar.width - e[4][1]]).toEqual([37, 37]);
  });

  it('shrinks it along with the icons, in whole pixels', () => {
    const l = mixed(Array.from({ length: 48 }, (_, i) => (i % 4 === 3 ? D : 1)));
    expect(l.size).toBeLessThan(52);
    expect(l.bar.width).toBeLessThanOrEqual(1920 - 16);
    expect(new Set(l.places.map((p) => p.width))).toEqual(new Set([l.size, Math.round(l.size / 4)]));
  });

  it('finds each of them under the mouse, the space halfway to its neighbours included', () => {
    const l = mixed([D, 1, D, D, 1]);
    l.places.forEach(({ x, width }, i) => expect([slotAt(l, x - width / 2 - 4.9), slotAt(l, x), slotAt(l, x + width / 2 + 4.9)]).toEqual([i, i, i]));
    expect([slotAt(l, l.places[0].x - 12), slotAt(l, l.places[4].x + 32)]).toEqual([-1, -1]);
  });

  it('keeps icons off a divider in a wave', () => {
    const l = mixed([1, D, 1, 1, D, 1]);
    for (let mouse = l.bar.x; mouse < l.bar.x + l.bar.width; mouse += 3) {
      const w = wave(l, mouse, 0.6);
      const e = l.places.map(({ x, width }) => { const half = (width / 2) * (width === 52 ? w.scale(x) : 1); return [w.move(x) - half, w.move(x) + half]; });
      e.slice(1).forEach(([left], i) => expect(left).toBeGreaterThan(e[i][1]));
    }
  });

  it('lets an icon be dragged past a divider, and a divider past an icon', () => {
    const icon = mixed([1, 1, D, 1]), half = 11.5; // the gap is at 1, the divider behind it
    expect(targetOnBar(icon, 1, { x: icon.places[2].x + 0.4 * half, y: icon.middle }, false)).toEqual({ kind: 'gap', index: 2 });
    expect(targetOnBar(icon, 1, { x: icon.places[2].x - 0.4 * half, y: icon.middle }, false)).toEqual({ kind: 'gap', index: 1 });
    const divider = mixed([1, D, 1, 1]);
    expect(targetOnBar(divider, 1, { x: divider.places[2].x + 20, y: divider.middle }, false)).toEqual({ kind: 'gap', index: 2 });
  });

  it("puts nothing between what stands behind the user's own icons", () => {
    const l = mixed([1, 1, D, 1, 1], {}, 2), over = (slot: number, gap: number | null = null, on = l) => targetOnBar(on, gap, { x: on.places[slot].x, y: on.middle });
    expect([2, 3, 4].map((slot) => over(slot))).toEqual(Array(3).fill({ kind: 'gap', index: 2 }));
    expect(over(1)).toEqual({ kind: 'onto', index: 1 });
    const held = mixed([1, 1, 1, D, 1, 1], {}, 3); // with the gap open at the end of the own ones
    expect([3, 4, 5].map((slot) => over(slot, 2, held))).toEqual(Array(3).fill({ kind: 'gap', index: 2 }));
    expect(targetOnBar(l, null, { x: l.bar.x + l.bar.width + 5, y: l.middle })).toEqual({ kind: 'gap', index: 2 });
  });
});

describe('gauges that are instruments of their own', () => {
  const widget = (kind: WidgetKind): Item => ({ id: kind, kind: 'widget', name: kind, widget: kind }), styles = ['ring', 'halo', 'housing'] as const;
  const share = (gauge: GaugeStyle, item: Item, skin = '') => shareOf(item, { gauge, skin });

  it('are wider than an icon, which clocks, notes and apps stay, and all of them on a skin picture', () => {
    for (const gauge of styles) {
      for (const kind of ['cpu', 'gpu', 'memory'] as const) expect(share(gauge, widget(kind))).toBeGreaterThan(1.2);
      for (const item of [widget('clock'), widget('notes'), { id: 'a', kind: 'app', name: 'A' } as Item]) expect(share(gauge, item)).toBe(1);
      expect([share(gauge, widget('cpu'), 'mine.png'), gaugeStyle({ gauge, skin: 'mine.png' }, widget('cpu')), gaugeStyle({ gauge, skin: '' }, null)]).toEqual([1, 'plate', 'plate']);
    }
    expect(share('plate', widget('cpu'))).toBe(1);
  });

  it('make the bar as much longer, and shrink with it', () => {
    for (const gauge of styles) {
      const wide = share(gauge, widget('memory')), l = layoutBar([1, wide, 1], setup, look, room);
      expect(l.bar.width - bar(3).bar.width).toBe(l.places[1].width - 52);
      const full = layoutBar([...icons(30), wide], setup, look, room);
      expect(full.bar.width).toBeLessThanOrEqual(1920 - 16);
      expect(Math.abs(full.places[30].width - wide * full.size)).toBeLessThanOrEqual(0.5);
    }
  });

  it('never touch an icon, not even in the largest wave', () => {
    for (const gauge of styles) {
      const l = layoutBar([1, 1, share(gauge, widget('memory')), 1, 1], setup, look, room);
      for (let mouse = l.bar.x; mouse < l.bar.x + l.bar.width; mouse += 3) {
        const w = wave(l, mouse, 1), e = l.places.map(({ x, width }) => [w.move(x) - (width / 2) * w.scale(x), w.move(x) + (width / 2) * w.scale(x)]);
        e.slice(1).forEach(([left], i) => expect(left).toBeGreaterThan(e[i][1]));
      }
    }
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
