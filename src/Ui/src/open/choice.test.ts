import { describe, expect, it } from 'vitest';
import type { OpenApp } from '../bridge/host';
import type { Item, OpenChoice, OpenFilter } from '../model/config';
import { allows, choicesOf, decide, eachWindow, hasIcon, shownOf, undecide } from './choice';

const app = (name: string, windows = 1, items: string[] = []): OpenApp =>
  ({ id: `${name.toLowerCase()}.exe`, name, picture: `open/${name}`, windows: Array.from({ length: windows }, (_, i) => ({ id: i + 1, title: `${name} ${i + 1}` })), items });
const choice = (name: string, show: boolean): OpenChoice => ({ id: `${name.toLowerCase()}.exe`, name, show });
const filter = (others: boolean, ...apps: OpenChoice[]): OpenFilter => ({ apps, others });
const names = (list: { name: string }[]) => list.map((a) => a.name).join(' ');

describe('what shows on a bar', () => {
  const open = [app('Brave', 2), app('Folders'), app('Discord')];

  it('is nothing as long as nothing is ticked', () => expect(shownOf(open, filter(false))).toEqual([]));

  it('is what was ticked, in the order in which it was opened', () => expect(names(shownOf(open, filter(false, choice('Discord', true), choice('Brave', true))))).toBe('Brave Discord'));

  it('is everything but what was switched off, once all others are ticked', () => expect(names(shownOf(open, filter(true, choice('Folders', false))))).toBe('Brave Discord'));

  it('asks the decision about a program before the rule for all others', () => {
    expect(allows(filter(true, choice('Brave', false)), 'brave.exe')).toBe(false);
    expect(allows(filter(false, choice('Brave', true)), 'brave.exe')).toBe(true);
    expect([true, false].map((others) => allows(filter(others), 'brave.exe'))).toEqual([true, false]);
  });

  it('leaves out a program without a window', () => expect(names(shownOf([app('Brave', 0), app('Folders')], filter(true)))).toBe('Folders'));

  it('keeps the windows of one program side by side', () =>
    expect(eachWindow(open).map(({ app, window }) => `${app.name} ${window.id}`)).toEqual(['Brave 1', 'Brave 2', 'Folders 1', 'Discord 1']));
});

describe('an icon of its own', () => {
  const icon = (id: string): Item => ({ id, kind: 'app', name: id }), folder: Item = { id: 'f', kind: 'folder', name: 'f', items: [icon('b')] };

  it('counts on the bar', () => expect(hasIcon(app('Brave', 1, ['b']), [icon('a'), icon('b')])).toBe(true));
  it('does not count in a folder, where nobody sees it', () => expect(hasIcon(app('Brave', 1, ['b']), [icon('a'), folder])).toBe(false));
  it('does not count on another dock', () => expect(hasIcon(app('Brave', 1, ['elsewhere']), [icon('a')])).toBe(false));
});

describe('deciding about a program', () => {
  it('adds it to the ones decided about', () => expect(decide(filter(false, choice('Brave', true)), app('Discord'), true)).toEqual([choice('Brave', true), choice('Discord', true)]));

  it('takes the place of an older decision, so that no list gets into another order', () =>
    expect(decide(filter(false, choice('Brave', true), choice('Discord', true)), app('Brave'), false)).toEqual([choice('Brave', false), choice('Discord', true)]));

  it('can be taken back, and what was decided about others in the meantime stays', () => {
    const before = [choice('Brave', true)], after = [choice('Brave', false), choice('Discord', false), choice('Folders', true)];
    expect(undecide(filter(true, ...after), 'brave.exe', before)).toEqual([choice('Brave', true), choice('Discord', false), choice('Folders', true)]);
    expect(undecide(filter(true, ...after), 'discord.exe', before)).toEqual([choice('Brave', false), choice('Folders', true)]);
  });
});

describe('the list to choose from', () => {
  it('has what is open first, and then what was decided about before, by name', () => {
    const { now, before } = choicesOf(filter(true, choice('Zoom', true), choice('Folders', false), choice('Audacity', false)), [app('Folders'), app('Brave')]);
    expect(now.map((c) => [c.name, c.show, c.picture])).toEqual([['Folders', false, 'open/Folders'], ['Brave', true, 'open/Brave']]);
    expect(before.map((c) => [c.name, c.show])).toEqual([['Audacity', false], ['Zoom', true]]);
  });
});
