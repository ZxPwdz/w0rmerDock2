import { describe, expect, it } from 'vitest';
import { search } from './search';

const icon = (name: string, group = '') => ({ name, group, path: `C:/icons/${group}/${name}.png` });
const library = [icon('steam'), icon('Steam_blue', 'Games'), icon('discord-round', 'Chat'), icon('photoshop'), icon('Adobe Photoshop CC', 'Adobe')];
const names = (text: string, app = '') => search(library, text, app).flatMap((g) => g.icons.map((i) => i.name));

describe('searching the icon library', () => {
  it('finds all the words in any order, in the name or the folder', () => {
    expect(names('shop adobe')).toEqual(['Adobe Photoshop CC']);
    expect(names('games')).toEqual(['Steam_blue']);
    expect(names('zzz')).toEqual([]);
  });
  it('puts icons that fit the app first until something is typed', () => {
    const [first] = search(library, '', 'Steam');
    expect(first.title).toBe('For Steam');
    expect(first.icons.map((i) => i.name)).toEqual(['steam', 'Steam_blue']);
    expect(search(library, 'discord', 'Steam')[0].title).toBe('Chat');
  });
});
