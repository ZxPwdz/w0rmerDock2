import { describe, expect, it } from 'vitest';
import {
  findItem, folderOf, insertItems, mergeItems, moveItem, newDivider, newWidget, opensPanel, removeItem, sortIntoGroups, ungroup, updateItem, withoutDividers, type Item,
} from './config';

const app = (id: string): Item => ({ id, kind: 'app', name: id.toUpperCase() });
const folder = (id: string, ...apps: string[]): Item => ({ id, kind: 'folder', name: id, items: apps.map(app) });

/** "a b [f: c d] e" */
const show = (items: Item[]) =>
  items.map((i) => (i.kind === 'folder' ? `[${i.name}: ${i.items!.map((x) => x.id).join(' ')}]` : i.id)).join(' ');

const dock = [app('a'), app('b'), folder('f', 'c', 'd'), app('e')];

describe('moving', () => {
  it.each([
    ['along the bar', 'a', { index: 2 }, 'b [f: c d] a e'],
    ['to the very end', 'a', { index: 3 }, 'b [f: c d] e a'],
    ['past the end is the end', 'a', { index: 99 }, 'b [f: c d] e a'],
    ['into a folder', 'a', { folder: 'f', index: 1 }, 'b [f: c a d] e'],
    ['out of a folder', 'c', { index: 0 }, 'c a b [f: d] e'],
    ['around inside a folder', 'c', { folder: 'f', index: 1 }, 'a b [f: d c] e'],
    ['a whole folder', 'f', { index: 0 }, '[f: c d] a b e'],
    ['a folder into itself does nothing', 'f', { folder: 'f', index: 0 }, 'a b [f: c d] e'],
  ] as const)('%s', (_, id, place, expected) => expect(show(moveItem(dock, id, place))).toBe(expected));

  it('never loses or duplicates an item, whatever goes where', () => {
    const everything = ['a', 'b', 'c', 'd', 'e'];
    const flat = (items: Item[]) => items.flatMap((i) => (i.items ? i.items.map((x) => x.id) : [i.id])).sort();
    for (const id of everything)
      for (const folderId of [undefined, 'f'])
        for (let index = 0; index < 6; index++)
          expect(flat(moveItem(dock, id, { folder: folderId, index }))).toEqual(everything);
  });

  it('keeps a folder whose only app is moved around inside it', () =>
    expect(show(moveItem([folder('f', 'a')], 'a', { folder: 'f', index: 0 }))).toBe('[f: a]'));

  it('removes a folder when its last app is dragged out', () =>
    expect(show(moveItem([folder('f', 'a'), app('b')], 'a', { index: 1 }))).toBe('b a'));
});

describe('making folders', () => {
  it('puts both apps in a new folder where the target was', () =>
    expect(show(mergeItems(dock, 'e', 'a', 'Tools'))).toBe('[Tools: a e] b [f: c d]'));
  it('adds to an existing folder', () => expect(show(mergeItems(dock, 'a', 'f'))).toBe('b [f: c d a] e'));
  it('hands over the contents when a folder lands on an app', () =>
    expect(show(mergeItems(dock, 'f', 'a', 'Tools'))).toBe('[Tools: a c d] b e'));
  it('works straight from inside another folder', () =>
    expect(show(mergeItems(dock, 'c', 'a', 'Tools'))).toBe('[Tools: a c] b [f: d] e'));
  it('ignores an app dropped on itself', () => expect(mergeItems(dock, 'a', 'a')).toBe(dock));
  it('can be undone', () => expect(show(ungroup(dock, 'f'))).toBe('a b c d e'));
});

describe('widgets', () => {
  const clock = newWidget('clock'), items = [app('a'), clock, folder('f', 'c')], kinds = (list: Item[]) => list.map((i) => i.kind).join(' ');

  it('stay on the bar, whatever they are dropped on', () => {
    expect(clock).toMatchObject({ kind: 'widget', name: 'Clock', widget: 'clock' });
    expect(mergeItems(items, clock.id, 'a')).toBe(items);
    expect(mergeItems(items, 'a', clock.id)).toBe(items);
    expect(kinds(moveItem(items, clock.id, { index: 0 }))).toBe('widget app folder');
    for (const next of [mergeItems(items, clock.id, 'f'), moveItem(items, clock.id, { folder: 'f', index: 0 })])
      expect(next.find((i) => i.kind === 'folder')!.items!.map((i) => i.id)).toEqual(['c']);
  });
});

describe('dividers', () => {
  const line = newDivider(), marks = (items: Item[]) => items.map((i) => (i.kind === 'divider' ? '|' : i.id)).join(' ');
  const bar = [app('a'), line, folder('f', 'c'), app('b')];

  it('move along the bar, but into no folder', () => {
    expect(marks(moveItem(bar, line.id, { index: 2 }))).toBe('a f | b');
    expect(moveItem(bar, line.id, { folder: 'f', index: 0 })).toBe(bar);
  });

  it('make no folder, neither held over something nor under it', () => {
    expect(mergeItems(bar, line.id, 'a')).toBe(bar);
    expect(mergeItems(bar, line.id, 'f')).toBe(bar);
    expect(mergeItems(bar, 'a', line.id)).toBe(bar);
  });

  it('are put between groups of folders, apps and widgets, which keep their order, and old ones go', () => {
    const own: Item = { ...app('w'), live: true }, clock = { ...newWidget('clock'), id: 'clock' }, cpu = { ...newWidget('cpu'), id: 'cpu' };
    const sorted = sortIntoGroups([line, app('a'), cpu, newDivider(), folder('f', 'c'), app('b'), clock, own, app('real')], ['real', 'w']);
    expect(marks(sorted)).toBe('f w real | a b | cpu clock');
    expect(new Set(sorted.map((i) => i.id)).size).toBe(sorted.length);
    expect(marks(sortIntoGroups(sorted, ['real']))).toBe('f w real | a b | cpu clock');
  });

  it('do not stand at an end when a group is empty', () => {
    expect(marks(sortIntoGroups([line, app('a'), app('b')], []))).toBe('a b');
    expect(marks(sortIntoGroups([], []))).toBe('');
  });

  it('can all be taken off at once', () => expect(marks(withoutDividers([line, ...bar.slice(1), newDivider()]))).toBe('f b'));
});

describe('the rest', () => {
  it('knows what opens a panel', () => {
    expect([app('a'), { ...app('b'), live: true }, folder('f', 'c'), newWidget('cpu')].map(opensPanel)).toEqual([false, true, true, false]);
  });
  it('inserts new apps on the bar or in a folder', () => {
    expect(show(insertItems(dock, [app('x'), app('y')], { index: 1 }))).toBe('a x y b [f: c d] e');
    expect(show(insertItems(dock, [app('x')], { folder: 'f', index: 2 }))).toBe('a b [f: c d x] e');
  });
  it('finds, changes and removes things inside folders', () => {
    expect(findItem(dock, 'd')?.name).toBe('D');
    expect(folderOf(dock, 'd')?.id).toBe('f');
    expect(folderOf(dock, 'a')).toBeUndefined();
    expect(findItem(updateItem(dock, 'd', { name: 'New' }), 'd')?.name).toBe('New');
    expect(show(removeItem(dock, 'd'))).toBe('a b [f: c] e');
  });
  it('leaves the original untouched', () => {
    const before = structuredClone(dock);
    mergeItems(dock, 'a', 'f');
    moveItem(dock, 'c', { index: 0 });
    updateItem(dock, 'd', { name: 'x' });
    expect(dock).toEqual(before);
  });
});
