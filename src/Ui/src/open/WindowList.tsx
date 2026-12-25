import { useEffect, useRef } from 'react';
import { useStore } from '../model/store';
import { closeWindows, showWindow } from './actions';
import type { Say } from './bars';
import './windows.css';

/** The windows of a program by their titles, as they come and go. A click on one shows it, its X closes it. */
export function WindowList({ id, say, close }: { id: string; say: Say; close: () => void }) {
  const now = useStore((s) => s.open.find((app) => app.id === id)), app = useRef(now);
  if (now) app.current = now; // still there while the card fades out
  useEffect(() => { if (!now) close(); }, [!now]);
  return (
    <div className="menu-list">
      {app.current?.windows.map((window) => {
        const title = window.title || app.current!.name;
        return (
          <div key={window.id} className="one-window" data-front={window.front || undefined} data-away={window.away || undefined} data-calls={window.calls || undefined}>
            <button onClick={() => { close(); showWindow(window); }}><span>{title}</span></button>
            <button className="close" aria-label={`Close ${title}`} onClick={() => closeWindows([window], say)}><svg viewBox="0 0 12 12"><path d="m2.5 2.5 7 7m0-7-7 7" /></svg></button>
          </div>
        );
      })}
    </div>
  );
}
