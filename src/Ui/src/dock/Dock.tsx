import { AnimatePresence } from 'motion/react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { host } from '../bridge/host';
import { FolderPanel } from '../folders/FolderPanel';
import { Floating } from '../menu/Floating';
import { MenuCard } from '../menu/MenuCard';
import { PopoverCard } from '../menu/PopoverCard';
import { opensPanel, type Item } from '../model/config';
import { themeOf, useStore, useWorn } from '../model/store';
import { WindowList } from '../open/WindowList';
import { edgeAt, themeStyle } from '../plate/Plate';
import { Front } from '../surface/Front';
import { Surface, type SurfaceHandle } from '../surface/Surface';
import { crest, reach } from '../theme/theme';
import { addApps, addFolder, guest, lookAgain, nextDock, open, openDock, openFile, pressGuest, pressWidget, resize, say, toggleFolder, toggleSearch } from './actions';
import { setArea, setBar } from './areas';
import { comeBack, mouseIsGone, mouseIsHere, useAutoHide } from './autohide';
import { DragControl } from './drag';
import { BarEngine, LIFT } from './engine';
import { Label, Leaving, SystemInfo, ToastCard } from './Extras';
import { contains, expand, measure, union, type Point } from './geometry';
import { BEHIND, guestsOf } from './guests';
import { scaleOf, shareOf, slotAt, slotX, waveGrowth, widthOf, type Rect } from './layout';
import { Portal } from './Portal';
import { useRoom } from './room';
import { Tile } from './Tile';
import { closeEverything, closeTopmost, showToast, ui } from './ui';
import './dock.css';

const LABEL_ROOM = { side: 130, above: 40, bubble: 54 };
/** How far the light around an icon reaches out of it, as a share of its size. See plate/light.css. */
const LIGHT = 0.46;
/** And how far the dot under it does, with its glow. */
const DOT = 0.3;
/** How far the mouse wheel turns for one step in size, and to get to the next dock, in the pixels a page would scroll. */
const WHEEL_STEP = 30, DOCK_STEP = 90;
/** How much an icon may have grown under the mouse before the portal around it has to grow as well. */
const PORTAL_FITS = 1.133;
/** Height of the line that a hidden dock leaves at the edge of the screen, its glow included. */
const EDGE_LINE = 10;

const calm = matchMedia('(prefers-reduced-motion: reduce)');

export function Dock() {
  const config = useStore((s) => s.config);
  const theme = useWorn(useStore(themeOf));
  const missing = useStore((s) => s.missing), running = useStore((s) => s.running), guests = useStore(guestsOf);
  const folderId = ui.use((s) => s.folder), live = ui.use((s) => s.live), drag = ui.use((s) => s.drag);
  const menu = ui.use((s) => s.menu), popover = ui.use((s) => s.popover);
  const toast = ui.use((s) => s.toast), leaving = ui.use((s) => s.leaving), launch = ui.use((s) => s.launch);
  const hovering = ui.use((s) => s.hovered !== null);
  const room = useRoom();
  const { edge, hover, hoverScale } = config;

  const geometry = useMemo(() => measure(config, theme, { folder: folderId, live, drag }, room, guests), [config, theme, folderId, live, drag, room, guests]);
  const { bar, slots, folder, panel, cells } = geometry;

  // ---- things that move -----------------------------------------------------------------------------------------------

  const surface = useRef<SurfaceHandle>(null), front = useRef<HTMLDivElement>(null);
  const [engine] = useState(() => new BarEngine((body, hovered) => {
    surface.current?.place(body);
    surface.current?.guide(hovered);
    front.current!.style.transform = `translate(${body.x.toFixed(1)}px, ${body.y}px)`;
  }));
  const clicked = useRef<(item: Item, another: boolean) => void>(() => {}); // the newest "click", which knows the look of now
  const [dragging] = useState(() => new DragControl(engine, (item, e) => clicked.current(item, e.shiftKey)));

  const click = (item: Item, another: boolean) => {
    if (item.kind === 'divider') return ui.set({ folder: null, naming: false }); // like a click on the bar beside it
    if (item.picture && item.kind !== 'open') return void openFile(item);
    const at = engine.rectOf(item.id); // null for an icon inside a folder
    if (at) surface.current?.send(at.x + at.width / 2);
    if (at && item.kind === 'app' && theme.portal > 0 && !missing.includes(item.id) && !calm.matches) {
      ui.set({ launch: { id: item.id, key: Date.now(), at: { x: at.x + at.width / 2, y: at.y + at.height / 2, size: Math.max(bar.size, at.width / PORTAL_FITS) } } });
    } else engine.hop(item.id);
    if (item.kind === 'widget') return pressWidget(item);
    if (opensPanel(item) && at) return void toggleFolder(item);
    if (item.kind === 'open') pressGuest(item.id, another, at!);
    else void open(item.id, false, another);
    ui.set({ folder: null, naming: false });
  };
  useLayoutEffect(() => { clicked.current = click; });

  const guestsBefore = useRef(guests);
  useLayoutEffect(() => {
    const gone = guestsBefore.current.find((g) => !guests.some((other) => other.id === g.id)), from = gone && engine.rectOf(gone.id);
    guestsBefore.current = guests;
    if (from) ui.set({ leaving: { item: gone, from } });
    engine.arrange(slots, { layout: bar, hover, scale: hoverScale, edge });
  }, [slots, bar, hover, hoverScale, edge]);

  // Always in the same order in the page, whatever their order on the bar, so that no element is ever taken out and put back.
  const tiles = [...slots.filter((s) => s !== null), ...(drag?.item ? [drag.item] : [])].sort((a, b) => (a.id < b.id ? -1 : 1));

  // ---- out of the way until it is needed --------------------------------------------------------------------------------

  const holding = !!drag?.item, raised = holding || !!(folderId || menu || popover || toast?.raise);
  const { away, gone } = useAutoHide(config.autoHide, raised || !!drag || !!toast);
  useEffect(() => void host.call('dock.away', { on: gone }), [gone]);

  // ---- where the window has to exist ------------------------------------------------------------------------------------

  const extra = hoverScale - 1, scale = scaleOf(bar.size), logo = crest(theme, scale);
  const shape = expand(bar.bar, reach(theme, scale));
  // A logo that sticks out of the bar goes along with its left end when a wave runs through the icons.
  const emblem = logo && { ...logo, x: bar.bar.x + logo.x - (hover === 'wave' ? waveGrowth(bar, extra) : 0), y: bar.bar.y + logo.y, width: logo.width + (hover === 'wave' ? waveGrowth(bar, extra) : 0) };
  const outline = emblem ? union(shape, emblem) : shape;
  const line = { x: bar.bar.x, y: edge === 'bottom' ? room.height - EDGE_LINE : 0, width: bar.bar.width, height: EDGE_LINE };
  // A dock that hides reaches down to its line, so that the mouse finds no gap on the way from one to the other.
  const atRest = gone ? line : config.autoHide ? union(shape, line) : shape;
  const lastBar = useRef(atRest);
  useLayoutEffect(() => {
    setBar(gone ? line : bar.bar);
    setArea('bar', gone ? atRest : union(lastBar.current, atRest)); // both, until the bar has finished growing or shrinking
    lastBar.current = atRest;
    return engine.whenStill(() => setArea('bar', atRest));
  }, [atRest.x, atRest.y, atRest.width, atRest.height]);

  const lastEmblem = useRef(emblem), shown = gone ? null : emblem;
  useLayoutEffect(() => {
    setArea('logo', shown && lastEmblem.current ? union(lastEmblem.current, shown) : shown);
    lastEmblem.current = shown;
    return engine.whenStill(() => setArea('logo', shown));
  }, [shown?.x, shown?.y, shown?.width, shown?.height]);

  useLayoutEffect(() => {
    if (!hovering) return engine.whenStill(() => setArea('hover', null));
    const names = Math.ceil(extra * bar.size * (0.5 + LIFT)) + (theme.bubble ? LABEL_ROOM.bubble : LABEL_ROOM.above), around = reach(theme, scale);
    const dot = Math.ceil(bar.size * (0.5 + DOT) * hoverScale - bar.bar.height / 2);
    const light = Math.max(dot, theme.hoverLight === 'none' ? 0 : Math.ceil(bar.size * (LIGHT * hoverScale + extra) - (bar.bar.height - bar.size) / 2));
    setArea('hover', expand(bar.bar, {
      side: LABEL_ROOM.side + (hover === 'wave' ? waveGrowth(bar, extra) : 0),
      top: Math.max(around.top, light, edge === 'bottom' ? names : 0), bottom: Math.max(around.bottom, light, edge === 'top' ? names : 0),
    }));
  }, [hovering, bar, hover, extra, edge, theme]);

  useLayoutEffect(() => {
    if (holding) setArea('drag', { x: 0, y: 0, ...room });
    else return engine.whenStill(() => setArea('drag', null));
  }, [holding, room]);

  // ---- in front, and with the keyboard, only while needed ---------------------------------------------------------------

  useEffect(() => void host.call('dock.raise', { on: raised }), [raised]);
  const typing = ui.use((s) => s.naming || s.popover !== null);
  useEffect(() => void host.call('dock.keyboard', { on: typing }), [typing]);

  // A real Windows folder is watched for as long as it is open. One that opens right after another takes its place by itself.
  const watching = useRef(false), showsLive = live !== null;
  useEffect(() => {
    if (watching.current && !showsLive) void host.call('live.close');
    watching.current = showsLive;
  }, [showsLive]);
  useEffect(() => { if (live && live.id !== folderId) ui.set({ live: null }); }, [live, folderId]);

  useEffect(() => {
    host.on('drag', (d) => dragging.outside(d));
    host.on('drop', (d) => dragging.dropped(d.items));
    host.on('command', (c) => (c === 'addApp' ? void addApps() : c === 'search' ? toggleSearch() : addFolder()));
    host.on('useDock', openDock);
    host.on('live', () => void lookAgain());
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
      const by = e.deltaY || e.deltaX; // with Shift it counts as sideways
      if (!by || !(e.ctrlKey || (e.shiftKey && !(e.target as Element).closest('.panel, .floating')))) return;
      e.preventDefault();
      turned = turned * by > 0 ? turned + by : by;
      if (Math.abs(turned) < (e.ctrlKey ? WHEEL_STEP : DOCK_STEP)) return;
      if (e.ctrlKey) resize(turned < 0 ? 'larger' : 'smaller');
      else nextDock(turned < 0 ? -1 : 1);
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
    if (!config.autoHide) { /* it has nowhere to go */ }
    else if (e) mouseIsHere(away);
    else mouseIsGone();
    if (drag || away) return;
    const at = e && { x: e.clientX, y: e.clientY };
    const covered = !!e && !!(e.target as Element).closest('.floating, .panel');
    surface.current?.point(at && !covered && contains(bar.bar, at) ? at : null);
    const item = at && !covered && !menu && !popover ? barItemAt(at) : null;
    engine.point(at, item?.id ?? null);
    if ((item?.id ?? null) !== ui.get().hovered) ui.set({ hovered: item?.id ?? null });
  };

  const press = (e: React.PointerEvent) => {
    if (away) return comeBack();
    const target = e.target as Element;
    if (target.closest('.floating')) return;
    const found = itemAt(e);
    if (menu || popover) ui.set({ menu: null, popover: null });
    if (folder && !found && !target.closest('.panel')) ui.set({ folder: null, naming: false });
    if (!found) return;
    const { item, rect } = found;
    if (e.button === 1 && (item.kind === 'open' || (item.kind === 'app' && !item.live))) return click(item, true); // like the wheel on a taskbar button
    if (e.button !== 0 || (menu?.kind === 'windows' && menu.id === item.id)) return; // a second click puts its list away
    dragging.down(item, { x: e.clientX, y: e.clientY }, { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }, !!item.picture || item === BEHIND);
  };

  const showMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const target = e.target as Element;
    if (target.closest('.floating') || drag || away) return;
    const near = itemAt(e), here = { x: e.clientX, y: e.clientY, width: 0, height: 0 };
    // Between two icons the bar is meant, and a divider goes right there.
    const beside = near && !target.closest('.panel') && (here.x < near.rect.x || here.x > near.rect.x + near.rect.width);
    const between = near && (near.item === BEHIND || (beside && near.item.kind !== 'divider'));
    const found = between ? null : near;
    ui.set({ hovered: null, popover: null });
    engine.point(null, null);
    if (found) ui.set({ menu: { kind: found.item.picture && found.item.kind !== 'open' ? 'file' : found.item.kind, id: found.item.id, anchor: found.rect } });
    else if (folder && target.closest('.panel')) ui.set({ menu: { kind: folder.kind, id: folder.id, anchor: here } });
    else if (contains(bar.bar, here) || (emblem && contains(emblem, here))) ui.set({ menu: { kind: 'bar', anchor: here } });
  };

  const onto = drag?.over.kind === 'onto' && drag.over.ready ? drag.over.id : null;
  const placeOf = (item: Item) => (slotX(bar, slots.indexOf(item)) - bar.bar.x) / bar.bar.width;
  const isRunning = (item: Item) => (item.kind === 'folder' ? !!item.items?.some((i) => running.includes(i.id)) : running.includes(item.id));
  const slide = edge === 'bottom' ? room.height - outline.y : -outline.y - outline.height;
  return (
    <div className="dock" style={{ ...themeStyle(theme), '--k': scale, '--away': `${slide}px` } as CSSProperties} data-edge={edge} data-dragging={holding || undefined} data-calm={config.animations === 0 || undefined}
      onPointerMove={point} onPointerLeave={() => point(null)} onPointerDown={press} onContextMenu={showMenu}>
      {config.autoHide && <i className="edge-line" data-shown={away || undefined} style={{ left: line.x, width: line.width }} />}
      <div className="bar-layer" data-away={away || undefined} data-gone={gone || undefined}>
        <Surface theme={theme} body={bar.bar} size={bar.size} handle={surface} moves hidden={gone} />
        <div ref={front} className="front"><Front theme={theme} size={bar.size} height={bar.bar.height} launch={launch?.key} /></div>
        {launch && <Portal key={launch.key} launch={launch} strength={theme.portal} />}
        {config.showSystemInfo && !gone && <SystemInfo bar={bar.bar} edge={edge} />}
        {!slots.length && (
          <p className="empty" style={{ left: bar.bar.x + bar.lead, top: bar.bar.y, width: bar.bar.width - bar.lead, height: bar.bar.height }}>Drop apps, files or folders here</p>
        )}
        {tiles.map((item) => (
          <Tile key={item.id} item={item} theme={theme} width={widthOf(shareOf(item, theme), bar.size)} size={bar.size} edge={edgeAt(theme, placeOf(item))}
            place={item.kind === 'divider' ? placeOf(item) : undefined} engine={engine} missing={missing.includes(item.id)}
            held={drag?.item?.id === item.id} entering={onto !== null && drag?.item?.id === item.id} ready={onto === item.id} open={folderId === item.id} running={isRunning(item)} launched={launch?.id === item.id} />
        ))}
        <Label engine={engine} bubble={theme.bubble} />
      </div>
      {leaving && <Leaving key={leaving.item.id} leaving={leaving} theme={theme} />}
      <AnimatePresence>
        {folder && panel && (
          <FolderPanel key={folder.id} folder={folder} panel={panel} cells={cells} theme={theme} edge={edge} size={config.plateSize} missing={missing} running={running}
            from={{ x: slotX(bar, slots.indexOf(folder)), y: edge === 'bottom' ? bar.bar.y : bar.bar.y + bar.bar.height }} />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {menu?.kind === 'windows' ? (
          <Floating key={menu.id} anchor={menu.anchor} edge={edge} className="menu windows"><WindowList id={guest(menu.id)?.id ?? ''} say={say} close={() => ui.set({ menu: null })} /></Floating>
        ) : menu && <MenuCard key={`${menu.kind} ${menu.anchor.x} ${menu.anchor.y}`} menu={menu} />}
      </AnimatePresence>
      <AnimatePresence>{popover && <PopoverCard key={`${popover.kind} ${popover.id}`} popover={popover} />}</AnimatePresence>
      <AnimatePresence>{toast && <ToastCard key={toast.id ?? toast.text} toast={toast} bar={bar.bar} edge={edge} />}</AnimatePresence>
    </div>
  );
}
