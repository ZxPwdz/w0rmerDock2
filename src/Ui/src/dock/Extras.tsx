// The small things around the bar: names, messages, the system read-out, icons on their way out.
import { motion } from 'motion/react';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { ItemIcon } from '../plate/FolderIcon';
import { Floating } from '../menu/Floating';
import { timeOf, useNow } from '../model/clock';
import { findItem, widgets, type Edge, type Item } from '../model/config';
import { useStore } from '../model/store';
import type { Theme } from '../theme/theme';
import { useArea } from './areas';
import type { BarEngine } from './engine';
import { expand } from './geometry';
import { guestsOf } from './guests';
import type { Rect } from './layout';
import { ui, type Toast, type Ui } from './ui';

/** What to call an icon under the mouse. A widget has more to say than it can show. */
function useNameOf(item: Item | null | undefined): string {
  const kind = item?.widget === 'notes' ? undefined : item?.widget, isClock = kind === 'clock';
  const reading = useStore((s) => (kind && !isClock ? s.system : null)), hours24 = useStore((s) => s.hours24), now = useNow(isClock);
  if (!kind) return item?.name ?? '';
  if (isClock) {
    const { hours, minutes, half } = timeOf(now, hours24);
    return `${now.toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' })}, ${hours}:${minutes}${hours24 ? '' : ` ${half}`}`;
  }
  const name = widgets.find(([k]) => k === kind)![1];
  if (reading?.[kind] == null) return name;
  return `${name} ${reading[kind]} %${kind === 'memory' ? `, ${gigabytes(reading.memoryUsed)} of ${gigabytes(reading.memoryTotal)}` : ''}`;
}

/** The name of the icon under the mouse. While dragging: what letting go would do. */
export function Label({ engine, bubble }: { engine: BarEngine; bubble: boolean }) {
  const element = useRef<HTMLDivElement>(null);
  const over = ui.use((s) => s.drag?.item && s.drag.over);
  const hovered = ui.use((s) => (s.hovered === s.folder || s.hovered === s.launch?.id ? null : s.hovered));
  const names = useStore((s) => s.config.showNames);
  const items = useStore((s) => s.config.items), guests = useStore(guestsOf);

  const name = useNameOf(!over && hovered && names ? findItem([...items, ...guests], hovered) : null);
  let text = name;
  if (over) {
    const onto = over.kind === 'onto' && over.ready ? findItem(items, over.id) : null;
    if (over.kind === 'away') text = 'Remove';
    else if (onto) text = onto.kind === 'folder' ? `Add to ${onto.name}` : 'New folder';
  }

  // Keeps showing the last text while it fades out.
  const last = useRef('');
  if (text) last.current = text;
  useLayoutEffect(() => {
    engine.attachLabel(element.current);
    return () => engine.attachLabel(null);
  }, [engine, last.current, bubble]);

  return <div ref={element} className="label card" data-shown={!!text || undefined} data-warn={over?.kind === 'away' || undefined} data-bubble={bubble || undefined}><span>{last.current}</span></div>;
}

const ABOVE_NAMES = 44;

export function ToastCard({ toast, bar, edge }: { toast: Toast; bar: Rect; edge: Edge }) {
  const timer = useRef(0);
  const stay = () => clearTimeout(timer.current);
  const leave = (seconds: number) => {
    stay();
    timer.current = window.setTimeout(() => ui.set({ toast: null }), seconds * 1000);
  };
  useEffect(() => { leave(toast.seconds ?? 6); return stay; }, [toast]);

  return (
    <Floating anchor={{ ...bar, x: bar.x + bar.width / 2, width: 0 }} edge={edge} gap={ABOVE_NAMES} className="toast">
      <div onPointerEnter={stay} onPointerLeave={() => leave(3)}>
        <span>{toast.text}</span>
        {(toast.actions ?? [{ label: 'OK', act: () => {} }]).map(({ label, act }) => (
          <button key={label} onClick={() => { ui.set({ toast: null }); act(); }}>{label}</button>
        ))}
      </div>
    </Floating>
  );
}

const gigabytes = (bytes: number) => {
  const gb = bytes / 1024 ** 3;
  return gb >= 1000 ? `${(gb / 1024).toFixed(2)} TB` : `${gb.toFixed(gb < 100 ? 1 : 0)} GB`;
};

/** Free space, graphics card and processor, as w0rmerDock 1 showed them. */
export function SystemInfo({ bar, edge }: { bar: Rect; edge: Edge }) {
  const reading = useStore((s) => s.system);
  const hidden = ui.use((s) => s.hovered !== null || s.folder !== null || !!(s.menu || s.popover || s.toast || s.drag));
  const width = 380, height = 24;
  const area = { x: bar.x + (bar.width - width) / 2, y: edge === 'bottom' ? bar.y - height - 9 : bar.y + bar.height + 9, width, height };
  useArea(reading && area);
  if (!reading) return null;
  return (
    <div className="system" data-hidden={hidden || undefined} style={{ left: area.x, top: area.y, width, height }}>
      <span><b>C:</b> {gigabytes(reading.driveFree)} free</span>
      {reading.gpu != null && <span><b>GPU</b> {reading.gpu}%</span>}
      <span><b>CPU</b> {reading.cpu}%</span>
    </div>
  );
}

/** An icon that was removed, or dropped into another: shrinks away and is gone. */
export function Leaving({ leaving: { item, from, to }, theme }: { leaving: NonNullable<Ui['leaving']>; theme: Theme }) {
  const end = to ? { x: to.x - from.x - from.width / 2, y: to.y - from.y - from.height / 2, scale: 0.15, opacity: 0.2 } : { scale: 0.3, opacity: 0, filter: 'blur(6px)' };
  const reachable = to ? { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), width: Math.abs(to.x - from.x) + from.width, height: Math.abs(to.y - from.y) + from.height } : from;
  useArea(expand(reachable, 8));
  return (
    <motion.div className="leaving" style={{ left: from.x, top: from.y, width: from.width, height: from.height }}
      initial={{ x: 0, y: 0, scale: 1, opacity: 1 }} animate={end} transition={{ duration: to ? 0.2 : 0.24, ease: to ? 'easeIn' : 'easeOut' }}
      onAnimationComplete={() => ui.set({ leaving: null })}>
      <ItemIcon theme={theme} item={item} />
    </motion.div>
  );
}
