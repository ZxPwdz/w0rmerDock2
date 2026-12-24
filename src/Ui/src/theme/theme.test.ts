import { describe, expect, it } from 'vitest';
import { parts, themeUniforms } from '../surface/renderer';
import { fragment } from '../surface/shader';
import { calmed, completeTheme, lookGroups, panelLook, reach, sections, type Theme } from './theme';

type LookFile = Partial<Theme> & { order: number };
const files = Object.values(import.meta.glob<LookFile>('../../../../themes/*.json', { eager: true, import: 'default' })).sort((a, b) => a.order - b.order);
const fields = new Map(sections.flatMap((s) => s.fields).map((f) => [f.key as string, f]));

describe('the looks that come with the dock', () => {
  it('have a section for the special ones', () => {
    expect(files.filter((f) => f.group === 'special').map((f) => f.name)).toEqual([
      'Neon HUD // Overdrive', 'Neon HUD', 'Steam Inspired', 'CurseX // Crimson', 'Liquid Glass // Ice', 'Matrix Terminal', 'Titanium', 'Aurora', 'Retro CRT', 'Solar Flare',
    ]);
  });

  it.each(files)('$name holds nothing Style Studio could not have set', ({ id, name, order, group, ...settings }) => {
    for (const [key, value] of Object.entries(settings)) {
      const field = fields.get(key), about = `${key}: ${value}`;
      expect(field, about).toBeDefined();
      if (field!.kind === 'range') {
        expect(value, about).toBeGreaterThanOrEqual(field!.min);
        expect(value, about).toBeLessThanOrEqual(field!.max);
      } else if (field!.kind === 'choice') expect(field!.options.map(([v]) => v), about).toContain(value);
      else if (field!.kind === 'colour') expect(value, about).toMatch(/^#[0-9a-f]{6}$/);
      else expect(typeof value, about).toBe(field!.kind === 'toggle' ? 'boolean' : 'string');
    }
  });

  it('are drawn by programs that know everything they are handed', () => {
    for (const look of files.map(completeTheme)) {
      const source = fragment(parts(look)), [defined, body] = [source.slice(0, source.indexOf('precision')), source.slice(source.indexOf('precision'))];
      expect(defined).not.toMatch(/-1|NaN|undefined/);
      for (const part of Object.keys(parts(look))) expect(body).toMatch(new RegExp(`\\b${part}\\b`));
      for (const setting of Object.keys(themeUniforms(look))) expect(body).toMatch(new RegExp(`uniform [^;]*\\b${setting}\\b`));
    }
  });
});

describe('the list of looks', () => {
  const titles = (looks: Theme[]) => lookGroups(looks).map((group) => [group.title, group.looks.length]);
  const builtIn = files.map((look) => completeTheme({ ...look, builtIn: true })), mine = completeTheme({ name: 'Mine' });

  it('starts with the showpieces and ends with your own', () => {
    expect(titles([mine, ...builtIn])).toEqual([['Special styles', 10], ['More looks', 8], ['Yours', 1]]);
  });

  it('has no title without looks under it', () => {
    expect(titles([mine])).toEqual([['Yours', 1]]);
  });
});

describe('animations turned down', () => {
  const lights = ['breathe', 'runner', 'scan', 'electric', 'rain', 'embers', 'pulse'] as const, looks = files.map(completeTheme);
  const moving = [...lights, 'energy', 'veils', 'cycle', 'speed', 'hoverStrength'] as const;

  it('are as the look was made at full intensity', () => {
    for (const look of looks) expect(calmed(look, 1)).toBe(look);
  });

  it('get weaker and slower step by step, and the rest of the look stays the same', () => {
    for (const look of looks) {
      let before = look;
      for (const intensity of [0.9, 0.6, 0.3, 0]) {
        const now = calmed(look, intensity);
        for (const key of moving) expect(now[key]).toBeLessThanOrEqual(before[key]);
        expect(now.speed).toBeLessThan(before.speed);
        expect({ ...now, ...Object.fromEntries(moving.map((key) => [key, look[key]])) }).toEqual(look);
        before = now;
      }
    }
  });

  it('put out the lights that only live from moving, but not what fills the bar', () => {
    for (const look of looks) {
      const still = calmed(look, 0);
      for (const key of lights) expect(still[key]).toBe(0);
      expect([still.energy > 0, still.veils > 0]).toEqual([look.energy > 0, look.veils > 0]);
    }
  });
});

describe('a look elsewhere than on the bar', () => {
  it('gives a folder nothing that only suits a long bar', () => {
    for (const look of files.map(completeTheme)) {
      const { tag, logo, markLeft, markRight, strips, guide } = panelLook(look);
      expect([tag, logo, markLeft, markRight, strips, guide]).toEqual(['', '', 'none', 'none', 0, 0]);
    }
  });

  it('reaches half as far on a dock half the size', () => {
    for (const look of files.map(completeTheme)) {
      const whole = reach(look), half = reach(look, 0.5);
      for (const side of ['side', 'top', 'bottom'] as const) expect(Math.abs(half[side] - whole[side] / 2)).toBeLessThanOrEqual(1);
    }
  });
});
