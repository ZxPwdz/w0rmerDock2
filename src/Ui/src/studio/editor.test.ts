import { describe, expect, it, vi } from 'vitest';

vi.mock('../bridge/host', () => ({ host: {} }));
const { freeName } = await import('./editor');

describe('names for new looks', () => {
  it('keeps a name that is free', () => expect(freeName('My Neon HUD', ['Neon HUD'])).toBe('My Neon HUD'));

  it('counts up from one that is taken, without piling up numbers', () => {
    expect(freeName('Mine', ['Mine'])).toBe('Mine 2');
    expect(freeName('Mine 2', ['Mine', 'Mine 2'])).toBe('Mine 3');
  });
});
