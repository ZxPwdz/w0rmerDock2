import { useEffect, useMemo, useState } from 'react';
import { host, type StartApp } from '../bridge/host';
import { addStartApp, open, openStartApp } from '../dock/actions';
import { ui } from '../dock/ui';
import type { Edge } from '../model/config';
import { useStore } from '../model/store';
import { find, type Hit } from './find';

/** The Start menu as it was the last time. It is read again whenever the search opens, and never in between. */
let known: Record<'programs' | 'store', StartApp[]> = { programs: [], store: [] };

/** Type two letters, press Enter, and the app opens. */
export function SearchCard({ edge }: { edge: Edge }) {
  const config = useStore((s) => s.config);
  const [text, setText] = useState(''), [chosen, choose] = useState(0);
  const [apps, setApps] = useState(known);
  const hits = useMemo(() => find(text, config, [...apps.programs, ...apps.store]), [text, config, apps]);

  useEffect(() => {
    const read = (part: keyof typeof known) => host.call('apps.list', { store: part === 'store' }).then((list) => setApps((known = { ...known, [part]: list })));
    void read('programs');
    void read('store');
  }, []);

  const start = (hit: Hit | undefined, admin: boolean) => {
    if (!hit) return;
    ui.set({ popover: null });
    if (hit.item) void open(hit.item.id, admin);
    else void openStartApp(hit.app!, admin);
  };

  const press = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') return start(hits[chosen], e.ctrlKey);
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const further = (e.key === 'ArrowUp') === (edge === 'bottom'); // the best one is next to the field, above or below
    choose(Math.max(0, Math.min(hits.length - 1, chosen + (further ? 1 : -1))));
  };

  return (
    <div className="search" data-up={edge === 'bottom' || undefined}>
      <input className="field" autoFocus spellCheck={false} value={text} placeholder="Type the name of an app" aria-label="Search for an app"
        onChange={(e) => { setText(e.target.value); choose(0); }} onKeyDown={press} />
      {text.trim() && !hits.length && <p>Nothing by that name.</p>}
      <ul role="listbox">
        {hits.map((hit, i) => (
          <li key={hit.item?.id ?? hit.app!.target} role="option" aria-selected={i === chosen} onPointerMove={() => choose(i)} onClick={(e) => start(hit, e.ctrlKey)}>
            {hit.app ? <img src={`apps?${encodeURIComponent(hit.app.target)}`} alt="" draggable={false} />
              : hit.item!.icon ? <img src={`icons/${encodeURIComponent(hit.item!.icon)}`} alt="" draggable={false} /> : <i />}
            <b>{hit.name}</b>
            <small>{hit.where}</small>
            {hit.app && <button className="button" onClick={(e) => { e.stopPropagation(); ui.set({ popover: null }); void addStartApp(hit.app!); }}>Add to the dock</button>}
          </li>
        ))}
      </ul>
    </div>
  );
}
