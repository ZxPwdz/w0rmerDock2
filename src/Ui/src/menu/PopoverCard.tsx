import { change, nameDock } from '../dock/actions';
import { ui, type Popover } from '../dock/ui';
import { findItem, type Item } from '../model/config';
import { docksOf } from '../model/docks';
import { useStore } from '../model/store';
import { Floating } from './Floating';
import { IconPicker } from './IconPicker';
import { NameField } from './NameField';
import { SearchCard } from './SearchCard';
import { useRecorder } from './recorder';

const close = () => ui.set({ popover: null });
const SEARCH = { gap: 14, tallest: 380 };

/** The small cards for changing one thing about an app, a folder or a whole dock, and the search. */
export function PopoverCard({ popover: { kind, id, anchor } }: { popover: Popover }) {
  const edge = useStore((s) => s.config.edge), config = useStore((s) => s.config);
  if (kind === 'search') return <Floating anchor={anchor} edge={edge} {...SEARCH}><SearchCard edge={edge} /></Floating>;
  const item = findItem(config.items, id), name = item?.name ?? docksOf(config).find((d) => kind === 'dock' && d.id === id)?.name;
  if (!item && kind !== 'dock') return null;
  return (
    <Floating anchor={anchor} edge={edge} className={`popover popover-${kind === 'dock' ? 'name' : kind}`}>
      {kind === 'icon' ? <IconPicker item={item!} onClose={close} />
        : kind === 'hotkey' ? <HotkeyCard app={item!} />
        : <><h3>{kind === 'dock' ? 'Name of this dock' : 'Name'}</h3><NameField value={name ?? ''} onDone={(to) => {
          if (to && kind === 'dock') nameDock(id, to);
          else if (to) change(id, { name: to });
          close();
        }} /></>}
    </Floating>
  );
}

function HotkeyCard({ app }: { app: Item }) {
  const [shown, forget] = useRecorder((hotkey) => change(app.id, { hotkey }));
  const taken = useStore((s) => s.hotkeysTaken.includes(app.id));

  const text = shown?.text || app.hotkey;
  const note = shown?.problem
    ?? (taken ? 'Another program already uses this one.' : shown?.hotkey ? `Opens ${app.name} from anywhere.` : 'Press the keys you want to use.');
  return (
    <>
      <h3>Hotkey</h3>
      <div className={`keys ${text ? '' : 'empty'}`}>{text ? text.split('+').filter(Boolean).map((k) => <kbd key={k}>{k}</kbd>) : 'None'}</div>
      <p className={shown?.problem || taken ? 'warn' : ''}>{note}</p>
      <div className="row">
        <button className="button" disabled={!app.hotkey} onClick={() => { change(app.id, { hotkey: undefined }); forget(); }}>Clear</button>
        <button className="button main" onClick={close}>Done</button>
      </div>
    </>
  );
}
