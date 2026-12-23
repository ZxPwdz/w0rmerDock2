import { describe, expect, it } from 'vitest';
import { cellAt, cellPosition, layoutPanel } from './panelLayout';

const room = { width: 1920, height: 680 };
const bar = { x: 245, y: 542, width: 1429, height: 98 };
const at = (anchor: number, edge: 'bottom' | 'top' = 'bottom') =>
  ({ anchor, size: 52, edge, room, bar: edge === 'bottom' ? bar : { ...bar, y: 40 } });

describe('the folder panel', () => {
  it('sits above a bar at the bottom and below a bar at the top, centred on its folder', () => {
    const low = layoutPanel(5, 5, at(900)), high = layoutPanel(5, 5, at(900, 'top'));
    expect(low.rect.y + low.rect.height).toBeLessThan(bar.y);
    expect(high.rect.y).toBeGreaterThan(40 + bar.height);
    expect(low.rect.x + low.rect.width / 2).toBeCloseTo(900, 0);
  });

  it('stays on screen for folders at the ends', () => {
    expect(layoutPanel(20, 20, at(30)).rect.x).toBeGreaterThan(0);
    const right = layoutPanel(20, 20, at(1900)).rect;
    expect(right.x + right.width).toBeLessThan(1920);
  });

  it('keeps its width while something hovers over it', () => {
    for (let n = 3; n < 40; n++) expect(layoutPanel(n, n + 1, at(900)).columns).toBe(layoutPanel(n, n, at(900)).columns);
  });

  it('keeps up to three apps in one row', () => {
    for (const cells of [1, 2, 3]) expect(layoutPanel(cells - 1, cells, at(900)).visible).toBe(layoutPanel(1, 1, at(900)).visible);
  });

  it('scrolls instead of growing out of the window', () => {
    const p = layoutPanel(80, 80, at(900));
    expect(p.scrolls).toBe(true);
    expect(p.rect.y).toBeGreaterThanOrEqual(12);
  });

  it('finds the slot under the mouse again', () => {
    const p = layoutPanel(9, 9, at(900));
    for (let i = 0; i < 9; i++) {
      const c = cellPosition(p, i);
      expect(cellAt(p, { x: p.grid.x + c.x + 40, y: p.grid.y + c.y + 40 }, 0, 9)).toBe(i);
    }
    expect(cellAt(p, { x: 5000, y: 5000 }, 0, 9)).toBe(9);
    expect(cellAt(p, { x: -50, y: -50 }, 0, 9)).toBe(0);
  });
});
