import { describe, expect, it } from 'vitest';
import type { Config, Item } from '../model/config';
import { completeTheme, defaults } from '../theme/theme';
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

  it('holds a gap as narrow as the divider that is dragged', () => {
    const divider: Item = { id: 'd', kind: 'divider', name: '' }, mixed = { ...config, items: [app('a'), divider, app('b')] };
    const g = measure(mixed, defaults, { folder: null, drag: { item: divider, over: { kind: 'bar', gap: 2 } } }, room);
    expect(ids(g.slots)).toBe('ab_');
    expect(g.bar.places.map((p) => p.width)).toEqual([52, 52, 13]);
    expect(g.bar.bar).toEqual(measure(mixed, defaults, { folder: null, drag: null }, room).bar.bar);
  });

  it('keeps pulse bars that rise above the bar on the screen, at the top', () => {
    const pulse = completeTheme({ ends: 'beat', padY: 18 }), at = (edge: 'top' | 'bottom', theme = pulse) => {
      const { y, height } = measure({ ...config, edge, edgeMargin: 0 }, theme, { folder: null, drag: null }, room).bar.bar;
      return edge === 'top' ? y : room.height - y - height;
    };
    expect([at('top'), at('bottom'), at('top', completeTheme({ ends: 'crown', padY: 18 }))]).toEqual([42, 0, 0]);
  });

  it('opens a gap for files from another program', () => {
    const g = measure(config, defaults, { folder: null, drag: { item: null, over: { kind: 'bar', gap: 4 } } }, room);
    expect(ids(g.slots)).toBe('abfc_');
  });
});

describe('programs behind the icons', () => {
  const guests = [{ id: 'open one', kind: 'open', name: 'one' }, { id: 'open two', kind: 'open', name: 'two' }] satisfies Item[], divider: Item = { id: 'd', kind: 'divider', name: '' };
  const at = (items: Item[], drag: Parameters<typeof measure>[2]['drag'] = null) => measure({ ...config, items }, defaults, { folder: null, drag }, room, guests);
  const kinds = (g: ReturnType<typeof at>) => g.slots.map((s) => (s ? { app: 'a', folder: 'f', divider: '|', open: 'o', widget: 'w' }[s.kind] : '_')).join('');

  it('stand apart, and none of them counts as the own ones', () => {
    const g = at([app('a'), app('b')]);
    expect([kinds(g), g.bar.own]).toEqual(['aa|oo', 2]);
    expect(measure({ ...config, items: [app('a')] }, defaults, { folder: null, drag: null }, room).slots).toHaveLength(1);
  });

  it('need no divider where one stands already, or where there is nothing to stand apart from', () => {
    expect(kinds(at([app('a'), divider]))).toBe('a|oo');
    expect(kinds(at([]))).toBe('oo');
  });

  it('stay behind the gap for whatever is dragged', () => {
    const a = app('a'), items = [a, app('b'), divider];
    expect(kinds(at(items, { item: a, over: { kind: 'bar', gap: 2 } }))).toBe('a|_|oo');
    expect(kinds(at(items, { item: divider, over: { kind: 'bar', gap: 2 } }))).toBe('aa_oo'); // the divider will be there itself
    expect(kinds(at(items, { item: divider, over: { kind: 'away' } }))).toBe('aa|oo');
    expect(at([], { item: null, over: { kind: 'bar', gap: 0 } }).bar.own).toBe(1);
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
