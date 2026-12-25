import { describe, expect, it } from 'vitest';
import { fit, GAP, HEIGHT, layoutTop, LEAST, MOST, SIDE, wishes, wishFor } from './layout';

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

describe('how wide a button wants to be', () => {
  it('goes by its title, up to a limit', () => {
    expect(wishFor(40)).toBe(83);
    expect(wishFor(1000)).toBe(MOST);
  });

  it('never becomes less, so that a title that changes does not push the others about', () => {
    const measure = (title: string) => title.length * 7, one = (title: string) => [{ id: 1, title }];
    const first = wishes(one('Downloads'), new Map(), measure), longer = wishes(one('Downloads (3 new)'), first, measure), shorter = wishes(one('D'), longer, measure);
    expect([first, longer, shorter].map((m) => m.get(1))).toEqual([106, 162, 162]);
  });

  it('forgets windows that are closed', () => expect([...wishes([{ id: 2, title: '' }], new Map([[1, 90], [2, 80]]), () => 0)]).toEqual([[2, 80]]));
});

describe('making everything fit', () => {
  it('leaves everything alone while there is room', () => expect(fit([100, 200, 50], 350)).toEqual([100, 200, 50]));

  it('takes from the widest first', () => {
    expect(fit([100, 200, 50], 330)).toEqual([100, 180, 50]);
    expect(fit([100, 200, 50], 240)).toEqual([95, 95, 50]);
    expect(fit([220, 220, 220, 220], 400)).toEqual([100, 100, 100, 100]);
  });

  it('never takes more than there is', () => {
    for (let room = 200; room < 1200; room += 37) {
      const widths = fit([220, 90, 140, 220, 60, 205, 77], room);
      expect(sum(widths)).toBeLessThanOrEqual(Math.max(room, 7 * LEAST));
      expect(Math.min(...widths)).toBeGreaterThanOrEqual(LEAST);
    }
  });

  it('goes no further than the icons', () => expect(fit([220, 220, 30], 40)).toEqual([LEAST, LEAST, LEAST]));

  it('has nothing to do without windows', () => expect(fit([], 500)).toEqual([]));
});

describe('the bar', () => {
  it('is as wide as the screen, with a little room around it', () => {
    const { body, buttons } = layoutTop([100, 150], 1920, false);
    expect(body).toEqual({ x: SIDE, y: GAP, width: 1920 - 2 * SIDE, height: HEIGHT });
    expect(buttons).toEqual([{ x: 13, width: 100 }, { x: 115, width: 150 }]);
  });

  it('can be only as wide as needed, and is in the middle then', () => {
    const { body, buttons } = layoutTop([100, 150], 1920, true);
    expect(body.width).toBe(281);
    expect(Math.abs(body.x + body.width / 2 - 960)).toBeLessThanOrEqual(1);
    expect(buttons[0].x - body.x).toBe(7);
    expect(body.x + body.width - (buttons[1].x + buttons[1].width)).toBe(22); // free, for a click that means the bar
  });

  it('is never wider than the screen, and keeps all buttons inside', () => {
    for (const narrow of [true, false]) for (const count of [1, 5, 12, 30, 45]) {
      const { body, buttons } = layoutTop(Array(count).fill(MOST), 1366, narrow), last = buttons.at(-1)!;
      expect(body.x).toBeGreaterThanOrEqual(SIDE);
      expect(body.width).toBeLessThanOrEqual(1366 - 2 * SIDE);
      expect(last.x + last.width).toBeLessThanOrEqual(body.x + body.width - 22);
      buttons.slice(1).forEach((b, i) => expect(b.x).toBe(buttons[i].x + buttons[i].width + 2));
    }
  });

  it('has room for a few words when nothing is open', () => expect(layoutTop([], 1920, true).body.width).toBe(150));
});
