import { describe, expect, it } from 'vitest';
import type { OpenApp, OpenWindow } from '../bridge/host';
import type { Item, OpenFilter } from '../model/config';
import { guestsOf, marksOf } from './guests';

const window = (id: number, more: Partial<OpenWindow> = {}): OpenWindow => ({ id, title: `Window ${id}`, ...more });
const program = (name: string, windows: OpenWindow[] = [window(1)], items: string[] = []): OpenApp => ({ id: `${name}.exe`, name, picture: `open/${name}`, windows, items });
const icon = (id: string): Item => ({ id, kind: 'app', name: id }), folder: Item = { id: 'f', kind: 'folder', name: 'f', items: [icon('inside')] };
const everything: OpenFilter = { apps: [], others: true };
const names = (open: OpenApp[], items: Item[] = [], filter = everything) => guestsOf({ open, config: { items, open: filter } }).map((g) => g.name).join(' ');

describe('programs behind the icons of the user', () => {
  it('are the ones that are open and allowed, in the order in which they were opened', () => {
    const open = [program('chess'), program('brave'), program('notepad')];
    expect(names(open)).toBe('chess brave notepad');
    expect(names(open, [], { apps: [{ id: 'notepad.exe', name: 'notepad', show: true }, { id: 'chess.exe', name: 'chess', show: true }], others: false })).toBe('chess notepad');
    expect(names(open, [], { apps: [], others: false })).toBe('');
  });

  it('are not shown twice, but one whose icon is in a folder is', () =>
    expect(names([program('chess', undefined, ['a']), program('brave', undefined, ['inside'])], [icon('a'), folder])).toBe('brave'));

  it('are the very same list while only titles and the window in use change', () => {
    const list = (title: string, front?: boolean) => guestsOf({ open: [program('brave', [{ id: 1, title, front }])], config: { items: [], open: everything } }), first = list('Tea');
    expect(list('Coffee', true)).toBe(first);
    expect(guestsOf({ open: [], config: { items: [], open: everything } })).not.toBe(first);
  });
});

describe('what the icon tells about its windows', () => {
  const marks = (...windows: Partial<OpenWindow>[]) => marksOf([program('brave', windows.map((w, i) => window(i, w)))], 'open brave.exe');

  it('is which one is in use, that all are put away, or that one calls', () => {
    expect([marks({}), marks({ front: true }), marks({ away: true }, { front: true })]).toEqual([' 1', 'front 1', 'front 2']);
    expect([marks({ away: true }, { away: true }), marks({ away: true }, {})]).toEqual(['away 2', ' 2']);
    expect([marks({ front: true }, { calls: true }), marks({ away: true, calls: true })]).toEqual(['calls 2', 'calls 1']);
  });

  it('is nothing once the program is gone', () => expect(marksOf([], 'open brave.exe')).toBe(' 0'));
});
