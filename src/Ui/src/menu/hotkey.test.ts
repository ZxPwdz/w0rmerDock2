import { describe, expect, it } from 'vitest';
import { record } from './hotkey';

const press = (code: string, keyCode: number, held = '') => record({
  code, keyCode, ctrlKey: held.includes('c'), altKey: held.includes('a'), shiftKey: held.includes('s'), metaKey: held.includes('w'),
});

describe('recording a hotkey', () => {
  it('writes combinations the way the program reads them', () => {
    expect(press('KeyK', 75, 'ca').hotkey).toBe('Ctrl+Alt+K');
    expect(press('Digit1', 49, 'cs').hotkey).toBe('Ctrl+Shift+1');
    expect(press('Numpad7', 103, 'w').hotkey).toBe('Win+Num7');
    expect(press('ArrowUp', 38, 'a').hotkey).toBe('Alt+Up');
    expect(press('Backslash', 220, 'c').hotkey).toBe('Ctrl+\\');
  });
  it('goes by the letter printed on the key, not its position', () => expect(press('KeyQ', 65, 'c').hotkey).toBe('Ctrl+A'));
  it('takes function keys on their own, but not letters', () => {
    expect(press('F9', 120).hotkey).toBe('F9');
    expect(press('KeyK', 75)).toMatchObject({ text: 'K', problem: expect.any(String) });
    expect(press('KeyK', 75, 's').hotkey).toBeUndefined();
  });
  it('shows what is held while waiting for the rest', () => {
    expect(press('ControlLeft', 17, 'c')).toEqual({ text: 'Ctrl+' });
    expect(press('ShiftLeft', 16, 'cs')).toEqual({ text: 'Ctrl+Shift+' });
  });
});
