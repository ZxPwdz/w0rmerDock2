import { useReducer, useState } from 'react';
import type { Theme } from '../theme/theme';
import './menu.css';

export type Entry = 'line' | { title: string; special?: boolean } | {
  label: string;
  /** Shown at the right end, for example the hotkey. */
  hint?: string;
  act?: () => void;
  /** Opens another page of the menu instead of doing something. */
  more?: () => Entry[];
  /** The menu stays open, to try the next one as well. */
  stay?: boolean;
  checked?: boolean;
  danger?: boolean;
  strong?: boolean;
  look?: Theme;
  onEnter?: () => void;
};

/** The look's colours on a sliver of its bar. */
const Swatch = ({ look }: { look: Theme }) => (
  <span className="swatch" style={look.skin
    ? { background: '#0b0b0c', boxShadow: `inset 0 2px ${look.accent}, inset 0 -2px ${look.accent2}` }
    : { background: `linear-gradient(100deg, ${look.accent}, ${look.accent2}) center / 100% 3px no-repeat, linear-gradient(${look.fillTop}, ${look.fillBottom})` }} />
);

/** What a menu offers, page by page. Where it opens and what it looks like around it is up to whoever shows it, in something with the class "menu". */
export function MenuList({ entries, close, onLeave }: { entries: Entry[]; close: () => void; onLeave?: () => void }) {
  const [page, setPage] = useState<{ title: string; entries: () => Entry[] } | null>(null);
  const [, again] = useReducer((n: number) => n + 1, 0);
  return (
    <>
      {page && <button className="menu-back" onClick={() => setPage(null)}><Arrow back />{page.title}</button>}
      <div className="menu-list" key={page?.title} onPointerLeave={onLeave}>
        {(page?.entries() ?? entries).map((entry, i) => entry === 'line' ? <hr key={i} /> : 'title' in entry ? <h5 key={i} data-special={entry.special || undefined}>{entry.title}</h5> : (
          <button key={i} className={`${entry.danger ? 'danger' : ''} ${entry.strong ? 'strong' : ''}`}
            onPointerEnter={entry.onEnter}
            onClick={() => {
              if (entry.more) return setPage({ title: entry.label, entries: entry.more });
              if (!entry.stay) close();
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
    </>
  );
}

const Tick = () => <svg className="mark" viewBox="0 0 12 12"><path d="M2 6.4 4.8 9.2 10 3.2" /></svg>;
const Arrow = ({ back }: { back?: boolean }) => <svg className="mark" viewBox="0 0 12 12"><path d={back ? 'M7.5 2.5 4 6l3.5 3.5' : 'M4.5 2.5 8 6l-3.5 3.5'} /></svg>;
