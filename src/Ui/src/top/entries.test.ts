import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Entry } from '../menu/MenuList';
import type { Config } from '../model/config';
import { completeTheme } from '../theme/theme';

vi.mock('../bridge/host', () => ({ host: { on() {}, call: async () => undefined } }));
const { getState, setState } = await import('../model/store');
const { ownEntries, topEntries } = await import('./entries');

type Real = Extract<Entry, { label: string }>;
const labels = (entries: Entry[]) => entries.map((e) => (e === 'line' ? '-' : 'title' in e ? `# ${e.title}` : `${e.checked ? '+' : ''}${e.label}`)).join(' | ');
const find = (entries: Entry[], label: string) => entries.find((e): e is Real => e !== 'line' && 'label' in e && e.label === label)!;
const top = () => getState().config.top;
const tried: (string | undefined)[] = [], own = () => ownEntries((look) => tried.push(look?.id));

beforeEach(() => {
  tried.length = 0;
  setState({
    themes: [completeTheme({ id: 'neon', name: 'Neon', group: 'special', builtIn: true }), completeTheme({ id: 'red', name: 'Red', builtIn: true }), completeTheme({ id: 'mine', name: 'Mine' })],
    config: { theme: 'red', items: [], open: { apps: [], others: false }, top: { on: true, theme: '', autoHide: false, narrow: false, apps: [], others: true } } as unknown as Config,
  });
});

describe('the menu of the bar itself', () => {
  it('has everything there is to choose', () => expect(labels(own())).toBe('Look | Open windows | Only as wide as needed | Hide until needed | - | Switch it off'));

  it('closes after each choice', () => {
    find(own(), 'Only as wide as needed').act!();
    find(own(), 'Hide until needed').act!();
    expect(labels(own())).toMatch(/\+Only as wide as needed \| \+Hide until needed/);
    expect(find(own(), 'Hide until needed').stay).toBe(false);
    find(own(), 'Switch it off').act!();
    expect(top()).toEqual({ on: false, theme: '', autoHide: true, narrow: true, apps: [], others: true });
  });

  it('tries a look on while the mouse is on it, and takes it with a click', () => {
    const looks = () => find(own(), 'Look').more!();
    expect(labels(looks())).toBe('+As the dock | # Special styles | Neon | # More looks | Red | # Yours | Mine');
    find(looks(), 'Mine').onEnter!();
    find(looks(), 'As the dock').onEnter!();
    expect(tried).toEqual(['mine', undefined]);
    expect(top().theme).toBe('');
    find(looks(), 'Neon').act!();
    expect(top().theme).toBe('neon');
    expect(tried.at(-1)).toBeUndefined();
    expect(getState().config.theme).toBe('red'); // the dock keeps its own
    expect(labels(looks())).toMatch(/^As the dock \| # Special styles \| \+Neon/);
  });
});

describe("the page in the dock's menu", () => {
  it('has the same, and switches the bar on and off', () => {
    expect(labels(topEntries())).toBe('+Show it | - | Look | Open windows | Only as wide as needed | Hide until needed');
    find(topEntries(), 'Show it').act!();
    expect(top().on).toBe(false);
    expect(labels(topEntries())).toMatch(/^Show it/);
  });

  it('stays open, because the bar is somewhere else and one wants to look', () => {
    const looks = find(topEntries(), 'Look').more!();
    expect([...topEntries(), ...looks].filter((e): e is Real => e !== 'line' && 'label' in e && !e.more).every((e) => e.stay)).toBe(true);
  });
});
