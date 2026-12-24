import { useEffect, useState } from 'react';
import { host } from '../bridge/host';
import { record, type Recorded } from './hotkey';

/** Listens for a key combination for as long as it is in use, and says what has been pressed so far. */
export function useRecorder(onHotkey: (hotkey: string) => void) {
  const [shown, setShown] = useState<Recorded | null>(null);
  useEffect(() => {
    // Until a new one is chosen, pressing the dock's own hotkeys must not open anything.
    void host.call('hotkeys.pause', { on: true });
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return;
      e.preventDefault();
      const recorded = record(e);
      setShown(recorded);
      if (!recorded.hotkey) return;
      void host.call('hotkeys.pause', { on: false });
      onHotkey(recorded.hotkey);
    };
    const up = () => setShown((s) => (s?.hotkey || s?.problem ? s : null));
    addEventListener('keydown', down);
    addEventListener('keyup', up);
    return () => {
      removeEventListener('keydown', down);
      removeEventListener('keyup', up);
      void host.call('hotkeys.pause', { on: false });
    };
  }, []);
  return [shown, () => setShown(null)] as const;
}
