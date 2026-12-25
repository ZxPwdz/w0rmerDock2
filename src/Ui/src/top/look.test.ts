import { describe, expect, it, vi } from 'vitest';
import { completeTheme, reach, type Theme } from '../theme/theme';
import { GAP } from './layout';

vi.mock('../bridge/host', () => ({ host: {} }));
const { chosenFor, SCALE, topLook } = await import('./look');

/** All that come with the dock. */
const looks = Object.values(import.meta.glob<Partial<Theme>>('../../../../themes/*.json', { eager: true, import: 'default' })).map(completeTheme);

describe('a look on the bar at the top', () => {
  it('is tested with every one there is', () => expect(looks.length).toBeGreaterThan(15));

  it.each(looks)('$name keeps its light within the strip that windows leave free', (look) => {
    const { side, top, bottom } = reach(topLook(look), SCALE);
    expect(Math.max(side, top, bottom)).toBeLessThanOrEqual(GAP);
  });

  it('frosts glass, and nothing else', () => {
    const glass = topLook(completeTheme({ material: 'glass', fillOpacity: 0.1, blur: 5 })), tinted = topLook(completeTheme({ material: 'glass', fillOpacity: 0.6, blur: 30 }));
    expect([glass.fillOpacity, glass.blur, tinted.fillOpacity, tinted.blur]).toEqual([0.3, 24, 0.6, 30]);
    expect(topLook(completeTheme({ fillOpacity: 0.1 })).fillOpacity).toBe(0.1);
  });
});

describe('which look it wears', () => {
  const theme = (id: string, accent = '#ff0000') => completeTheme({ id, accent });
  const state = (own: string, preview: Theme | null = null) =>
    ({ preview, themes: [theme('classic-red'), theme('aurora')], config: { theme: 'classic-red', top: { theme: own } } }) as unknown as Parameters<typeof chosenFor>[0];

  it('is the one of the dock, until it has one of its own', () => expect([chosenFor(state('')).id, chosenFor(state('aurora')).id]).toEqual(['classic-red', 'aurora']));
  it('is the one of the dock again when its own is gone', () => expect(chosenFor(state('deleted')).id).toBe('classic-red'));

  it('follows Style Studio while that changes the same look, and stays as it is for any other', () => {
    expect(chosenFor(state('', theme('classic-red', '#00ff00'))).accent).toBe('#00ff00');
    expect(chosenFor(state('aurora', theme('aurora', '#00ff00'))).accent).toBe('#00ff00');
    expect(chosenFor(state('aurora', theme('classic-red', '#00ff00'))).id).toBe('aurora');
  });
});
