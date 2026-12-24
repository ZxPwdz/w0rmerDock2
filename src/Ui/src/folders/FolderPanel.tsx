import { motion } from 'motion/react';
import { useMemo, useRef } from 'react';
import { host } from '../bridge/host';
import { change } from '../dock/actions';
import { useArea } from '../dock/areas';
import { expand, union, type Geometry } from '../dock/geometry';
import type { Edge, Item } from '../model/config';
import { scaleOf } from '../dock/layout';
import { useRoom } from '../dock/room';
import { ui } from '../dock/ui';
import { NameField } from '../menu/NameField';
import { ItemIcon } from '../plate/FolderIcon';
import { Light } from '../plate/Light';
import { Surface } from '../surface/Surface';
import { panelLook, reach, type Theme } from '../theme/theme';
import { cellPosition, HEADER, type PanelLayout } from './panelLayout';
import './folders.css';

interface Props {
  folder: Item;
  panel: PanelLayout;
  cells: Geometry['cells'];
  /** Middle of the folder's icon, where the panel grows from. */
  from: { x: number; y: number };
  theme: Theme;
  edge: Edge;
  size: number;
  missing: string[];
  running: string[];
}

export function FolderPanel({ folder, panel, cells, from, theme, edge, size, missing, running }: Props) {
  const look = useMemo(() => panelLook(theme), [theme]);
  const naming = ui.use((s) => s.naming);
  const landed = ui.use((s) => s.landed);
  const dragging = ui.use((s) => s.drag !== null);
  const room = useRoom();
  const { rect, cell } = panel;

  // Down to the bar without a gap, so that dragging from one to the other never leaves the window.
  const bridge = { x: rect.x, y: Math.min(rect.y, from.y), width: rect.width, height: Math.abs(from.y - rect.y) };
  useArea(union(expand(rect, reach(look, scaleOf(size))), bridge));

  // Drawn in a fixed order: React would restart the movement of any cell that changes places in the page.
  const scroller = useRef<HTMLDivElement>(null);
  const shown = cells.flatMap((item, index) => (item ? [{ item, index }] : [])).sort((a, b) => (a.item.id < b.item.id ? -1 : 1));

  return (
    <motion.div className="panel-layer" style={{ transformOrigin: `${from.x}px ${from.y}px` }}
      initial={{ opacity: 0, scale: 0.55 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.7, transition: { duration: 0.13, ease: 'easeIn' } }}
      transition={{ type: 'spring', stiffness: 430, damping: 32, opacity: { duration: 0.12 } }}>
      <Surface theme={look} body={rect} size={size} />
      <div className="panel" data-id-folder={folder.id} style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}>
        <div className="panel-head" style={{ height: HEADER }}>
          {naming
            ? <NameField value={folder.name} onDone={(name) => { if (name) change(folder.id, { name }); ui.set({ naming: false }); }} />
            : <button className="panel-name" title="Rename" onClick={() => ui.set({ naming: true })}>{folder.name}</button>}
          {folder.live && !naming && (
            <button className="panel-more" title="Open in Explorer" aria-label="Open in Explorer" onClick={() => { void host.call('item.open', { id: folder.id }); ui.set({ folder: null }); }}>
              <svg viewBox="0 0 16 16"><path d="M6.5 3.5H3.5v9h9v-3M9 3h4v4M13 3 7.5 8.5" /></svg>
            </button>
          )}
        </div>
        <div ref={scroller} className="panel-grid" data-scrolls={panel.scrolls || undefined}
          style={{ left: panel.grid.x - rect.x, width: panel.columns * cell.width + (panel.scrolls ? 12 : 0), height: panel.visible }}>
          <div style={{ height: (Math.ceil(cells.length / panel.columns) || 1) * cell.height }}>
            {shown.map(({ item, index }) => {
              const at = cellPosition(panel, index);
              const place: Record<string, string> = { '--x': `${at.x}px`, '--y': `${at.y}px` };
              if (landed?.id === item.id) {
                place['--from-x'] = `${landed.x - panel.grid.x - cell.width / 2}px`;
                place['--from-y'] = `${landed.y - panel.grid.y - size / 2 - 6 + (scroller.current?.scrollTop ?? 0)}px`;
              }
              return (
                <div key={item.id} className="cell" data-id={item.id} data-missing={missing.includes(item.id) || undefined} data-running={running.includes(item.id) || undefined}
                  data-landed={landed?.id === item.id || undefined} data-still={dragging || undefined}
                  style={{ width: cell.width, height: cell.height, ...place }}>
                  <div className="cell-icon" style={{ width: size, height: size }}><Light kind={theme.hoverLight} /><ItemIcon theme={theme} item={item} /></div>
                  <span title={item.name}>{item.name}</span>
                </div>
              );
            })}
          </div>
          {!cells.length && <p className="panel-empty">{folder.live ? 'Nothing in here' : 'Drag apps here'}</p>}
        </div>
      </div>
      {/* keeps the layer's size, and with it the picture's sharpness, independent of what is inside */}
      <div style={{ width: room.width, height: room.height }} data-edge={edge} />
    </motion.div>
  );
}
