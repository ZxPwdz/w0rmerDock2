import { useEffect, useReducer, useState } from 'react';
import { ui, type Menu } from '../dock/ui';
import { getState, setState, useStore } from '../model/store';
import type { Theme } from '../theme/theme';
import { Floating } from './Floating';
import { entriesFor, type Entry } from './entries';

/** The look's colours on a sliver of its bar. */
const Swatch = ({ look }: { look: Theme }) => (
  <span className="swatch" style={look.skin
    ? { background: '#0b0b0c', boxShadow: `inset 0 2px ${look.accent}, inset 0 -2px ${look.accent2}` }
    : { background: `linear-gradient(100deg, ${look.accent}, ${look.accent2}) center / 100% 3px no-repeat, linear-gradient(${look.fillTop}, ${look.fillBottom})` }} />
);

export function MenuCard({ menu }: { menu: Menu }) {
  const edge = useStore((s) => s.config.edge);
  const [entries] = useState(() => entriesFor(menu));
  const [page, setPage] = useState<{ title: string; entries: () => Entry[] } | null>(null);
  const [, again] = useReducer((n: number) => n + 1, 0);

  // A look that was only being tried on goes back in the wardrobe.
  useEffect(() => () => { if (getState().preview) setState({ preview: null }); }, []);

  return (
    <Floating anchor={menu.anchor} edge={edge} className="menu">
      {page && <button className="menu-back" onClick={() => setPage(null)}><Arrow back />{page.title}</button>}
      <div className="menu-list" key={page?.title} onPointerLeave={() => { if (getState().preview) setState({ preview: null }); }}>
        {(page?.entries() ?? entries).map((entry, i) => entry === 'line' ? <hr key={i} /> : 'title' in entry ? <h5 key={i} data-special={entry.special || undefined}>{entry.title}</h5> : (
          <button key={i} className={`${entry.danger ? 'danger' : ''} ${entry.strong ? 'strong' : ''}`}
            onPointerEnter={entry.onEnter}
            onClick={() => {
              if (entry.more) return setPage({ title: entry.label, entries: entry.more });
              if (!entry.stay) ui.set({ menu: null });
              entry.act?.();
              again();
            }}>
            {entry.look && <Swatch look={entry.look} />}
            <span>{entry.label}</span>
            {entry.hint && <kbd>{entry.hint}</kbd>}
            {entry.checked && <Tick />}
            {entry.more && <Arrow />}
          </button>
        ))}
      </div>
    </Floating>
  );
}

const Tick = () => <svg className="mark" viewBox="0 0 12 12"><path d="M2 6.4 4.8 9.2 10 3.2" /></svg>;
const Arrow = ({ back }: { back?: boolean }) => <svg className="mark" viewBox="0 0 12 12"><path d={back ? 'M7.5 2.5 4 6l3.5 3.5' : 'M4.5 2.5 8 6l-3.5 3.5'} /></svg>;
