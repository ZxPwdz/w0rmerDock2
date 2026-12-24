import { describe, expect, it } from 'vitest';
import type { Config, Item } from '../model/config';
import { defaults } from '../theme/theme';
import { measure, placeNear } from './geometry';
import type { Over } from './ui';

const app = (id: string): Item => ({ id, kind: 'app', name: id });
const folder: Item = { id: 'f', kind: 'folder', name: 'F', items: [app('x'), app('y')] };
const config = { edge: 'bottom', edgeMargin: 40, plateSize: 52, gap: 10, items: [app('a'), app('b'), folder, app('c')] } as Config;
const room = { width: 1920, height: 680 };
const ids = (list: (Item | null)[]) => list.map((i) => i?.id ?? '_').join('');

describe('what stands where', () => {
  it('shows every item when nothing is dragged', () => {
    const g = measure(config, defaults, { folder: 'f', drag: null }, room);
    expect(ids(g.slots)).toBe('abfc');
    expect(ids(g.cells)).toBe('xy');
  });

  it('takes a dragged icon out and holds a gap for it, on the bar or in the folder', () => {
    const a = config.items[0];
    expect(ids(measure(config, defaults, { folder: null, drag: { item: a, over: { kind: 'bar', gap: 2 } } }, room).slots)).toBe('bf_c');
    const inside = measure(config, defaults, { folder: 'f', drag: { item: a, over: { kind: 'panel', gap: 1 } } }, room);
    expect(ids(inside.slots)).toBe('bfc');
    expect(ids(inside.cells)).toBe('x_y');
  });

  it('does not move the panel under the mouse once the icon gets there', () => {
    const drag = (over: Over) => measure({ ...config, items: [app('a'), { ...folder, items: ['x', 'y', 'z'].map(app) }] }, defaults,
      { folder: 'f', drag: { item: app('a'), over } }, room).panel!.rect;
    expect(drag({ kind: 'panel', gap: 0 })).toEqual(drag({ kind: 'away' }));
  });

  it('shows what is in a Windows folder, and holds no gap there for anything', () => {
    const downloads: Item = { ...app('d'), live: true }, withIt = { ...config, items: [app('a'), downloads] };
    const live = { id: 'd', files: ['1', '2', '3', '4'].map(app) };
    expect(ids(measure(withIt, defaults, { folder: 'd', live, drag: null }, room).cells)).toBe('1234');
    expect(ids(measure(withIt, defaults, { folder: 'd', live: { ...live, id: 'other' }, drag: null }, room).cells)).toBe('');
    const rows = (drag: { item: Item; over: Over } | null) => measure(withIt, defaults, { folder: 'd', live, drag }, room).panel!.rect;
    expect(rows({ item: app('a'), over: { kind: 'bar', gap: 0 } })).toEqual(rows(null));
  });

  it('closes the gap when the icon is far away', () => {
    const g = measure(config, defaults, { folder: null, drag: { item: config.items[1], over: { kind: 'away' } } }, room);
    expect(ids(g.slots)).toBe('afc');
  });

  it('opens a gap for files from another program', () => {
    const g = measure(config, defaults, { folder: null, drag: { item: null, over: { kind: 'bar', gap: 4 } } }, room);
    expect(ids(g.slots)).toBe('abfc_');
  });
});

describe('placing a menu', () => {
  const size = { width: 200, height: 300 };
  it('goes above at the bottom of the screen and below at the top', () => {
    expect(placeNear({ x: 900, y: 560, width: 52, height: 52 }, size, 'bottom', room).y).toBe(250);
    expect(placeNear({ x: 900, y: 60, width: 52, height: 52 }, size, 'top', room).y).toBe(122);
  });
  it('switches sides rather than covering what it belongs to', () => {
    expect(placeNear({ x: 900, y: 100, width: 52, height: 52 }, size, 'bottom', room).y).toBe(162);
  });
  it('stays inside the window', () => {
    expect(placeNear({ x: 0, y: 560, width: 52, height: 52 }, size, 'bottom', room).x).toBe(8);
    expect(placeNear({ x: 1900, y: 560, width: 20, height: 52 }, size, 'bottom', room).x).toBe(1712);
  });
});
