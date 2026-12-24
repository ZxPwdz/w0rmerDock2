import { describe, expect, it } from 'vitest';
import type { Config, Item } from './config';
import { addDock, dockInUse, docksOf, neighbour, removeDock, renameDock, switchTo } from './docks';

const app = (name: string, more: Partial<Item> = {}): Item => ({ id: name.toLowerCase(), kind: 'app', name, ...more });
const names = (items: Item[] = []) => items.map((i) => i.name).join(' ');
const one = { theme: 'classic-red', items: [app('Mail'), app('Notes')] } as Config;
const two = {
  theme: 'neon-hud', items: [app('Steam')], dock: 'games',
  docks: [{ id: 'work', name: 'Work', theme: 'titanium', items: [app('Mail')] }, { id: 'games', name: 'Games' }],
} as Config;

describe('several docks', () => {
  it('starts out with one that needs no settings', () => {
    expect(docksOf(one)).toEqual([{ id: 'main', name: 'Main' }]);
    expect(dockInUse(one).name).toBe('Main');
    expect(removeDock(one)).toBeNull();
    expect(neighbour(one, 1).id).toBe('main');
  });

  it('switches icons and look, and keeps those of the other one', () => {
    const work = switchTo(two, 'work')!;
    expect([names(work.items), work.theme, work.dock]).toEqual(['Mail', 'titanium', 'work']);
    expect(work.docks).toEqual([{ id: 'work', name: 'Work' }, { id: 'games', name: 'Games', theme: 'neon-hud', items: two.items }]);
    const back = switchTo({ ...two, ...work }, 'games')!;
    expect(back).toEqual({ docks: two.docks, dock: 'games', items: two.items, theme: 'neon-hud' });
  });

  it('has nowhere to go from the dock in use, or to one that is gone', () => {
    expect(switchTo(two, 'games')).toBeNull();
    expect(switchTo(two, 'nowhere')).toBeNull();
  });

  it('adds an empty one with the same look right behind the one in use', () => {
    const added = addDock(one, 'Games');
    expect([added.items, added.theme]).toEqual([[], 'classic-red']);
    expect(added.docks.map((d) => d.name)).toEqual(['Main', 'Games']);
    expect(added.dock).toBe(added.docks[1].id);
    expect(names(added.docks[0].items)).toBe('Mail Notes');
  });

  it('copies icons under new ids, and leaves the hotkeys to the first', () => {
    const full = { ...one, items: [app('Mail', { hotkey: 'Ctrl+Alt+M' }), { id: 'f', kind: 'folder', name: 'Tools', items: [app('Saw')] } as Item] };
    const copy = addDock(full, 'Main 2', true);
    expect(names(copy.items)).toBe('Mail Tools');
    expect(names(copy.items[1].items)).toBe('Saw');
    expect(copy.items[0].hotkey).toBeUndefined();
    const ids = [...copy.items, ...copy.items[1].items!, ...full.items, ...full.items[1].items!].map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('goes to the one before when one is deleted, or to the next from the first', () => {
    const left = removeDock(two)!;
    expect([left.docks.length, left.dock, names(left.items)]).toEqual([1, 'work', 'Mail']);
    const first = { ...two, ...switchTo(two, 'work')! };
    expect(removeDock(first)!.dock).toBe('games');
  });

  it('goes round in both directions', () => {
    expect([neighbour(two, 1).id, neighbour(two, -1).id, neighbour(two, 2).id]).toEqual(['work', 'work', 'games']);
  });

  it('renames any of them', () => {
    expect(renameDock(two, 'work', 'Office')).toEqual({ docks: [{ ...two.docks![0], name: 'Office' }, two.docks![1]], dock: 'games' });
  });
});
