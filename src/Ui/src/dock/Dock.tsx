import { AnimatePresence } from 'motion/react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { host } from '../bridge/host';
import { FolderPanel } from '../folders/FolderPanel';
import { MenuCard } from '../menu/MenuCard';
import { PopoverCard } from '../menu/PopoverCard';
import type { Item } from '../model/config';
import { themeOf, useStore, useWorn } from '../model/store';
import { edgeAt, themeStyle } from '../plate/Plate';
import { Front } from '../surface/Front';
import { Surface, type SurfaceHandle } from '../surface/Surface';
import { reach } from '../theme/theme';
import { addApps, addFolder, open, resize } from './actions';
import { setArea, setBar } from './areas';
import { DragControl } from './drag';
import { BarEngine, LIFT } from './engine';
import { Label, Leaving, SystemInfo, ToastCard } from './Extras';
import { contains, expand, measure, union, type Point } from './geometry';
import { scaleOf, slotAt, slotX, waveGrowth, type Rect } from './layout';
import { useRoom } from './room';
import { Tile } from './Tile';
import { closeEverything, closeTopmost, showToast, ui } from './ui';
import './dock.css';

const LABEL_ROOM = { side: 130, above: 40 };
/** How far the light around an icon reaches out of it, as a share of its size. See plate/light.css. */
const LIGHT = 0.46;
/** How far the mouse wheel turns for one step in size, in the pixels a page would scroll. */
const WHEEL_STEP = 30;

export function Dock() {
  const config = useStore((s) => s.config);
  const theme = useWorn(useStore(themeOf));
  const missing = useStore((s) => s.missing);
  const folderId = ui.use((s) => s.folder), drag = ui.use((s) => s.drag);
  const menu = ui.use((s) => s.menu), popover = ui.use((s) => s.popover);
  const toast = ui.use((s) => s.toast), leaving = ui.use((s) => s.leaving);
  const hovering = ui.use((s) => s.hovered !== null);
  const room = useRoom();
  const { edge, hover, hoverScale } = config;

  const geometry = useMemo(() => measure(config, theme, { folder: folderId, drag }, room), [config, theme, folderId, drag, room]);
  const { bar, slots, folder, panel, cells } = geometry;

  // ---- things that move -----------------------------------------------------------------------------------------------

  const surface = useRef<SurfaceHandle>(null), front = useRef<HTMLDivElement>(null);
  const [engine] = useState(() => new BarEngine((body, hovered) => {
    surface.current?.place(body);
    surface.current?.guide(hovered);
    front.current!.style.transform = `translate(${body.x.toFixed(1)}px, ${body.y}px)`;
  }));
  const [dragging] = useState(() => new DragControl(engine, (item) => click(item)));

  const click = (item: Item) => {
    engine.hop(item.id);
    const at = engine.rectOf(item.id); // null for an icon inside a folder
    if (at) surface.current?.send(at.x + at.width / 2);
    if (item.kind === 'folder') return ui.set({ folder: ui.get().folder === item.id ? null : item.id, naming: false, landed: null });
    void open(item.id);
    ui.set({ folder: null, naming: false });
  };

  useLayoutEffect(() => engine.arrange(slots.map((s) => s?.id ?? null), { layout: bar, hover, scale: hoverScale, edge }), [slots, bar, hover, hoverScale, edge]);

  // Always in the same order in the page, whatever their order on the bar, so that no element is ever taken out and put back.
  const tiles = [...slots.filter((s) => s !== null), ...(drag?.item ? [drag.item] : [])].sort((a, b) => (a.id < b.id ? -1 : 1));

  // ---- where the window has to exist ------------------------------------------------------------------------------------

  const extra = hoverScale - 1, scale = scaleOf(bar.size);
  const atRest = expand(bar.bar, reach(theme, scale));
  const lastBar = useRef(atRest);
  useLayoutEffect(() => {
    setBar(bar.bar);
    setArea('bar', union(lastBar.current, atRest)); // both, until the bar has finished growing or shrinking
    lastBar.current = atRest;
    return engine.whenStill(() => setArea('bar', atRest));
  }, [atRest.x, atRest.y, atRest.width, atRest.height]);

  useLayoutEffect(() => {
    if (!hovering) return engine.whenStill(() => setArea('hover', null));
    const names = Math.ceil(extra * bar.size * (0.5 + LIFT)) + LABEL_ROOM.above, around = reach(theme, scale);
    const light = theme.hoverLight === 'none' ? 0 : Math.ceil(bar.size * (LIGHT * hoverScale + extra) - (bar.bar.height - bar.size) / 2);
    setArea('hover', expand(bar.bar, {
      side: LABEL_ROOM.side + (hover === 'wave' ? waveGrowth(bar, extra) : 0),
      top: Math.max(around.top, light, edge === 'bottom' ? names : 0), bottom: Math.max(around.bottom, light, edge === 'top' ? names : 0),
    }));
  }, [hovering, bar, hover, extra, edge, theme]);

  const holding = !!drag?.item;
  useLayoutEffect(() => {
    if (holding) setArea('drag', { x: 0, y: 0, ...room });
    else return engine.whenStill(() => setArea('drag', null));
  }, [holding, room]);

  // ---- in front, and with the keyboard, only while needed ---------------------------------------------------------------

  const raised = holding || !!(folder || menu || popover);
  useEffect(() => void host.call('dock.raise', { on: raised }), [raised]);
  const typing = ui.use((s) => s.naming || s.popover !== null);
  useEffect(() => void host.call('dock.keyboard', { on: typing }), [typing]);

  useEffect(() => {
    host.on('drag', (d) => dragging.outside(d));
    host.on('drop', (d) => dragging.dropped(d.items));
    host.on('command', (c) => (c === 'addApp' ? void addApps() : addFolder()));
    host.on('toast', (text) => { if (text) showToast(text, { seconds: 10 }); });
    // Windows catches Esc while the dock has no keyboard focus; hand it on as if it had been typed here.
    host.on('dismiss', (how) => {
      if (how === 'click') closeEverything();
      else (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (ui.get().drag) dragging.cancel();
      else closeTopmost();
    });
    let turned = 0; // a mouse wheel turns 100 at a time, a touchpad reports many small steps
    addEventListener('wheel', (e) => {
      if (!e.ctrlKey || !e.deltaY) return;
      e.preventDefault();
      turned = turned * e.deltaY > 0 ? turned + e.deltaY : e.deltaY;
      if (Math.abs(turned) < WHEEL_STEP) return;
      resize(turned < 0 ? 'larger' : 'smaller');
      turned = 0;
    }, { passive: false });
  }, []);

  // ---- the mouse ------------------------------------------------------------------------------------------------------

  /** The icon on the bar at this point, the space halfway to its neighbours included. */
  const barItemAt = (at: Point): Item | null => {
    const slot = slotAt(bar, at.x), item = slot >= 0 ? slots[slot] : null;
    if (!item) return null;
    const enlarged = engine.rectOf(item.id);
    return contains(bar.bar, at) || (enlarged && contains(enlarged, at)) ? item : null;
  };

  const itemAt = (e: React.MouseEvent): { item: Item; rect: Rect } | null => {
    const cell = (e.target as Element).closest<HTMLElement>('.cell');
    if (cell) {
      const item = cells.find((c) => c?.id === cell.dataset.id), r = cell.querySelector('.cell-icon')!.getBoundingClientRect();
      return item ? { item, rect: { x: r.x, y: r.y, width: r.width, height: r.height } } : null;
    }
    if ((e.target as Element).closest('.panel')) return null;
    const item = barItemAt({ x: e.clientX, y: e.clientY });
    return item && { item, rect: engine.rectOf(item.id)! };
  };

  const point = (e: React.PointerEvent | null) => {
    if (drag) return;
    const at = e && { x: e.clientX, y: e.clientY };
    const covered = !!e && !!(e.target as Element).closest('.floating, .panel');
    surface.current?.point(at && !covered && contains(bar.bar, at) ? at : null);
    const item = at && !covered && !menu && !popover ? barItemAt(at) : null;
    engine.point(at, item?.id ?? null);
    if ((item?.id ?? null) !== ui.get().hovered) ui.set({ hovered: item?.id ?? null });
  };

  const press = (e: React.PointerEvent) => {
    const target = e.target as Element;
    if (target.closest('.floating')) return;
    const found = itemAt(e);
    if (menu || popover) ui.set({ menu: null, popover: null });
    if (folder && !found && !target.closest('.panel')) ui.set({ folder: null, naming: false });
    if (e.button !== 0 || !found) return;
    const { item, rect } = found;
    dragging.down(item, { x: e.clientX, y: e.clientY }, { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
  };

  const showMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const target = e.target as Element;
    if (target.closest('.floating') || drag) return;
    const found = itemAt(e), here = { x: e.clientX, y: e.clientY, width: 0, height: 0 };
    ui.set({ hovered: null, popover: null });
    engine.point(null, null);
    if (found) ui.set({ menu: { kind: found.item.kind, id: found.item.id, anchor: found.rect } });
    else if (folder && target.closest('.panel')) ui.set({ menu: { kind: 'folder', id: folder.id, anchor: here } });
    else if (contains(bar.bar, here)) ui.set({ menu: { kind: 'bar', anchor: here } });
  };

  const onto = drag?.over.kind === 'onto' && drag.over.ready ? drag.over.id : null;
  const placeOf = (item: Item) => (slotX(bar, slots.indexOf(item)) - bar.bar.x) / bar.bar.width;
  return (
    <div className="dock" style={themeStyle(theme)} data-edge={edge} data-dragging={holding || undefined} data-calm={config.animations === 0 || undefined}
      onPointerMove={point} onPointerLeave={() => point(null)} onPointerDown={press} onContextMenu={showMenu}>
      <Surface theme={theme} body={bar.bar} size={bar.size} handle={surface} moves />
      <div ref={front} className="front"><Front theme={theme} size={bar.size} height={bar.bar.height} /></div>
      {config.showSystemInfo && <SystemInfo bar={bar.bar} edge={edge} />}
      {!slots.length && (
        <p className="empty" style={{ left: bar.bar.x, top: bar.bar.y, width: bar.bar.width, height: bar.bar.height }}>Drop apps, files or folders here</p>
      )}
      {tiles.map((item) => (
        <Tile key={item.id} item={item} theme={theme} size={bar.size} edge={edgeAt(theme, placeOf(item))} engine={engine} missing={missing.includes(item.id)}
          held={drag?.item?.id === item.id} entering={onto !== null && drag?.item?.id === item.id} ready={onto === item.id} open={folderId === item.id} />
      ))}
      <Label engine={engine} />
      {leaving && <Leaving key={leaving.item.id} leaving={leaving} theme={theme} />}
      <AnimatePresence>
        {folder && panel && (
          <FolderPanel key={folder.id} folder={folder} panel={panel} cells={cells} theme={theme} edge={edge} size={config.plateSize} missing={missing}
            from={{ x: slotX(bar, slots.indexOf(folder)), y: edge === 'bottom' ? bar.bar.y : bar.bar.y + bar.bar.height }} />
        )}
      </AnimatePresence>
      <AnimatePresence>{menu && <MenuCard key={`${menu.kind} ${menu.anchor.x} ${menu.anchor.y}`} menu={menu} />}</AnimatePresence>
      <AnimatePresence>{popover && <PopoverCard key={`${popover.kind} ${popover.id}`} popover={popover} />}</AnimatePresence>
      <AnimatePresence>{toast && <ToastCard key={toast.id ?? toast.text} toast={toast} bar={bar.bar} edge={edge} />}</AnimatePresence>
    </div>
  );
}
