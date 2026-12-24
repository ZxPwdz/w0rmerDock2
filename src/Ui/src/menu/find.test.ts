import { describe, expect, it } from 'vitest';
import type { Config, Item } from '../model/config';
import { find, fit } from './find';

const app = (name: string): Item => ({ id: name.toLowerCase(), kind: 'app', name });
const config = {
  theme: 'classic-red', dock: 'work',
  items: [app('Visual Studio Code'), app('Notepad++'), { id: 'f', kind: 'folder', name: 'Play', items: [app('Steam')] }, { id: 'w', kind: 'widget', name: 'Clock', widget: 'clock' }],
  docks: [{ id: 'work', name: 'Work' }, { id: 'games', name: 'Games', items: [app('Chess'), app('Steam')] }],
} as Config;
const startMenu = ['Notepad', 'Notepad++', 'Visual Studio Installer', 'Chess Titans', 'Steam Support Center', 'Clock'].map((name) => ({ name, target: name }));
const names = (text: string) => find(text, config, startMenu).map((h) => h.name);

describe('the search', () => {
  it('finds nothing before something is typed', () => expect(find('  ', config, startMenu)).toEqual([]));

  it('puts what is on the dock first', () => {
    expect(names('st')).toEqual(['Steam', 'Steam Support Center', 'Visual Studio Code', 'Visual Studio Installer']);
    expect(names('chess')).toEqual(['Chess', 'Chess Titans']);
  });

  it('understands first letters, parts of words and several words', () => {
    expect(names('vsc')).toEqual(['Visual Studio Code']);
    expect(names('vis inst')).toEqual(['Visual Studio Installer']);
    expect(names('pad')).toEqual(['Notepad++']);
  });

  it('lists an app once, where it is quickest to reach, and says where', () => {
    const hits = find('steam', config, startMenu);
    expect(hits[0]).toMatchObject({ name: 'Steam', where: 'On the dock, Play' });
    expect(hits.filter((h) => h.name === 'Steam').length).toBe(1);
    expect(find('chess', config, startMenu)[0].where).toBe('Games');
    expect(find('notepad', config, startMenu).map((h) => h.where)).toEqual(['On the dock']);
  });

  it('leaves widgets alone', () => expect(find('clock', config, startMenu)[0]).toMatchObject({ where: 'Start menu' }));

  it('shows no more than fit', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ name: `Tool ${i}`, target: `${i}` }));
    expect(find('tool', config, many).length).toBe(7);
  });

  it('ranks a name by how it matches', () => {
    const ranks = ['paint', 'paint shop', 'my paint', 'pretty ant', 'repainted', 'word'].map((name) => fit(name, name === 'pretty ant' ? 'pa' : 'paint'));
    expect(ranks).toEqual([6, 5, 4, 3, 2, 0]);
  });
});
