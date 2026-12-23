// Turns key presses into text such as "Ctrl+Alt+K". The names have to match Hotkey.TryParse in HotkeyService.cs.

const named: Record<string, string> = {
  Space: 'Space', Tab: 'Tab', Enter: 'Enter', Backspace: 'Backspace', Insert: 'Insert', Delete: 'Delete', Home: 'Home', End: 'End',
  PageUp: 'PageUp', PageDown: 'PageDown', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Pause: 'Pause',
  Minus: '-', Equal: '=', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']',
  Backslash: '\\', Backquote: '`',
};

type Press = Pick<KeyboardEvent, 'code' | 'keyCode' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>;

function keyName(e: Press): string | null {
  const numpad = /^Numpad(\d)$/.exec(e.code);
  if (numpad) return `Num${numpad[1]}`;
  // keyCode follows the keyboard's own layout, as Windows does; "code" would be wrong on AZERTY.
  if ((e.keyCode >= 65 && e.keyCode <= 90) || (e.keyCode >= 48 && e.keyCode <= 57)) return String.fromCharCode(e.keyCode);
  if (/^F([1-9]|1\d|2[0-4])$/.test(e.code)) return e.code;
  return named[e.code] ?? null;
}

export interface Recorded {
  /** What is held down so far, for showing while typing. */
  text: string;
  /** The finished hotkey, once there is one that can be used. */
  hotkey?: string;
  problem?: string;
}

export function record(e: Press): Recorded {
  const held = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Win'].filter(Boolean) as string[];
  const key = keyName(e);
  if (!key) return { text: held.join('+') + (held.length ? '+' : '') };
  const text = [...held, key].join('+');
  // A plain letter would stop working in every other program.
  const works = e.ctrlKey || e.altKey || e.metaKey || /^F\d+$|^Pause$/.test(key);
  return works ? { text, hotkey: text } : { text, problem: 'Add Ctrl, Alt or Win to it' };
}
