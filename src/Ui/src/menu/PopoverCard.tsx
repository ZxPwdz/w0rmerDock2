import { useEffect, useState } from 'react';
import { host } from '../bridge/host';
import { change } from '../dock/actions';
import { ui, type Popover } from '../dock/ui';
import { findItem, type Item } from '../model/config';
import { useStore } from '../model/store';
import { Floating } from './Floating';
import { record, type Recorded } from './hotkey';
import { IconPicker } from './IconPicker';
import { NameField } from './NameField';

const close = () => ui.set({ popover: null });

/** The small cards for changing one thing about an app or folder. */
export function PopoverCard({ popover: { kind, id, anchor } }: { popover: Popover }) {
  const edge = useStore((s) => s.config.edge);
  const item = useStore((s) => findItem(s.config.items, id));
  if (!item) return null;
  return (
    <Floating name="popover" anchor={anchor} edge={edge} className={`popover popover-${kind}`}>
      {kind === 'icon' ? <IconPicker item={item} onClose={close} />
        : kind === 'hotkey' ? <HotkeyCard app={item} />
        : <><h3>Name</h3><NameField value={item.name} onDone={(name) => { if (name) change(id, { name }); close(); }} /></>}
    </Floating>
  );
}

function HotkeyCard({ app }: { app: Item }) {
  const [shown, setShown] = useState<Recorded | null>(null);
  const taken = useStore((s) => s.hotkeysTaken.includes(app.id));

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
      change(app.id, { hotkey: recorded.hotkey });
    };
    const up = () => setShown((s) => (s?.hotkey || s?.problem ? s : null));
    addEventListener('keydown', down);
    addEventListener('keyup', up);
    return () => {
      removeEventListener('keydown', down);
      removeEventListener('keyup', up);
      void host.call('hotkeys.pause', { on: false });
    };
  }, [app.id]);

  const text = shown?.text || app.hotkey;
  const note = shown?.problem
    ?? (taken ? 'Another program already uses this one.' : shown?.hotkey ? `Opens ${app.name} from anywhere.` : 'Press the keys you want to use.');
  return (
    <>
      <h3>Hotkey</h3>
      <div className={`keys ${text ? '' : 'empty'}`}>{text ? text.split('+').filter(Boolean).map((k) => <kbd key={k}>{k}</kbd>) : 'None'}</div>
      <p className={shown?.problem || taken ? 'warn' : ''}>{note}</p>
      <div className="row">
        <button className="button" disabled={!app.hotkey} onClick={() => { change(app.id, { hotkey: undefined }); setShown(null); }}>Clear</button>
        <button className="button main" onClick={close}>Done</button>
      </div>
    </>
  );
}
