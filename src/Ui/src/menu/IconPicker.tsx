import { memo, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { host, type Icon, type LibraryIcon } from '../bridge/host';
import { change } from '../dock/actions';
import type { Item } from '../model/config';
import { useStore } from '../model/store';
import { search } from './search';

/** Picks an icon from the folders you keep icons in, from any picture, or takes back the program's own. */
export function IconPicker({ item, onClose }: { item: Item; onClose: () => void }) {
  const [library, setLibrary] = useState<LibraryIcon[] | null>(null);
  const [text, setText] = useState('');
  const folders = useStore((s) => s.config.iconFolders);
  const wanted = useDeferredValue(text);

  useEffect(() => { void host.call('library.list').then(setLibrary); }, [folders]);
  const groups = useMemo(() => search(library ?? [], wanted, item.name), [library, wanted, item.name]);

  const use = (icon: Icon | null | undefined) => { if (icon) change(item.id, { icon: icon.file, iconShape: icon.shape }); };

  return (
    <>
      <header>
        <input className="field" autoFocus spellCheck={false} value={text} onChange={(e) => setText(e.target.value)}
          placeholder={library?.length ? `Search ${library.length.toLocaleString('en')} icons` : 'Search'} />
        <button className="button" onClick={() => void host.call('icon.pick').then(use)}>Browse…</button>
        {item.kind === 'app'
          ? <button className="button" onClick={() => void host.call('icon.original', { target: item.target }).then(use)}>Original icon</button>
          : <button className="button" onClick={() => change(item.id, { icon: undefined, iconShape: undefined })}>Show contents</button>}
        <button className="button main" onClick={onClose}>Done</button>
      </header>
      <div className="library">
        {groups.map(({ title, icons }) => <Group key={title} title={title} icons={icons} onPick={(path) => void host.call('icon.use', { path }).then(use)} />)}
        {library && !groups.length && (
          <p className="nothing">
            {library.length ? 'Nothing by that name.' : 'Tell the dock where you keep your icons, and they show up here.'}
          </p>
        )}
        {library && (
          <button className="button add-folder" onClick={() => void host.call('library.addFolder')}>Add a folder with icons…</button>
        )}
      </div>
    </>
  );
}

const Group = memo(function Group({ title, icons, onPick }: { title: string; icons: LibraryIcon[]; onPick: (path: string) => void }) {
  return (
    <section style={{ containIntrinsicHeight: `${28 + Math.ceil(icons.length / 8) * 64}px` }}>
      <h4>{title}</h4>
      <div className="library-grid">
        {icons.map(({ path, name }) => (
          <button key={path} title={name} onClick={() => onPick(path)}>
            <img src={`library?${encodeURIComponent(path)}`} alt={name} loading="lazy" decoding="async" draggable={false} />
          </button>
        ))}
      </div>
    </section>
  );
}, (a, b) => a.icons === b.icons && a.title === b.title);
