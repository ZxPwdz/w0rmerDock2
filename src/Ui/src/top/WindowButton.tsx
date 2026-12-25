import { motion } from 'motion/react';
import type { OpenApp, OpenWindow } from '../bridge/host';
import { closeWindows, showWindow } from '../open/actions';
import { GAP, HEIGHT, WITH_TITLE } from './layout';
import { sayAt } from './store';

/** One window. A click does what it does on the taskbar; the X and the middle button close it. */
export function WindowButton({ app, window, x, width }: { app: OpenApp; window: OpenWindow; x: number; width: number }) {
  const title = window.title || app.name, small = width < WITH_TITLE;
  const close = () => closeWindows([window], sayAt({ x, width, y: 0, height: GAP + HEIGHT }));
  return (
    <motion.div className="window" data-id={window.id} data-front={window.front || undefined} data-away={window.away || undefined} data-calls={window.calls || undefined}
      data-small={small || undefined} style={{ width, translate: `${x}px` }}
      initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10, transition: { duration: 0.12 } }} transition={{ duration: 0.18, ease: 'easeOut' }}
      onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }} onAuxClick={(e) => { if (e.button === 1) close(); }}>
      <button className="show" aria-label={title} aria-pressed={!!window.front} onClick={() => showWindow(window)}>
        <img src={app.picture} alt="" draggable={false} />
        {!small && <span>{title}</span>}
      </button>
      {!small && <button className="close" aria-label={`Close ${title}`} onClick={close}><svg viewBox="0 0 12 12"><path d="m2.5 2.5 7 7m0-7-7 7" /></svg></button>}
    </motion.div>
  );
}
