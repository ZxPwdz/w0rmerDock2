import { AnimatePresence } from 'motion/react';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { host } from '../bridge/host';
import { setPanels, useArea } from '../dock/areas';
import { expand } from '../dock/geometry';
import type { Rect } from '../dock/layout';
import { useRoom } from '../dock/room';
import { Message } from '../menu/Message';
import type { DeskPanel } from '../model/config';
import { getState, themeOf, useStore } from '../model/store';
import { themeStyle } from '../plate/Plate';
import { reach, type Theme } from '../theme/theme';
import { placeOf, resize } from './actions';
import { remember } from './contents';
import { DeskMenu } from './DeskMenu';
import { cancel, grab, wasDrag } from './drag';
import { Frame } from './Frame';
import { known } from './list';
import { deskLook, inkOn, isBright } from './look';
import { contentOf } from './Panels';
import { WIDTH } from './place';
import { drivesOf, hasGraphics, useReadings } from './readings';
import { desk, roomier } from './store';
import './desk.css';

/** How far the mouse wheel turns for one step in size, in the pixels a page would scroll. */
const WHEEL_STEP = 30;

export function Desk() {
  const panels = useStore((s) => s.config.desk), locked = useStore((s) => s.config.deskLocked), theme = useStore(themeOf);
  const moving = desk.use((s) => s.moving), menu = desk.use((s) => s.menu), toast = desk.use((s) => s.toast), notes = desk.use((s) => s.notes);
  const drives = useReadings(drivesOf), graphics = useReadings(hasGraphics);
  const room = useRoom(), look = useMemo(() => deskLook(theme), [theme]);

  // Always in the same order in the page, whatever lies in front, or a note would forget how far it was scrolled.
  const shown = known(panels).map((panel, z) => ({ panel, z, rect: placeOf(panel, { drives, graphics, notes }, room) })).sort((a, b) => (a.panel.id < b.panel.id ? -1 : 1));
  useLayoutEffect(() => { if (!moving) setPanels(shown.map((s) => s.rect)); });
  useArea(moving && { x: 0, y: 0, ...room });
  useEffect(() => remember({ drives, graphics, notes }), [drives, graphics, notes]);

  const open = menu !== null, wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open) void host.call('desk.menu', { at: null });
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    // Windows sees the click elsewhere, and Esc while this page has no keyboard.
    host.on('dismiss', () => { cancel(); desk.set({ menu: null }); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape') { cancel(); desk.set({ menu: null }); } });
    let turned = 0; // a mouse wheel turns 100 at a time, a touchpad reports many small steps
    addEventListener('wheel', (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const id = panelAt(e.target), { moving } = desk.get();
      if (!id || !e.deltaY || moving || getState().config.deskLocked) return;
      turned = turned * e.deltaY > 0 ? turned + e.deltaY : e.deltaY;
      if (Math.abs(turned) < WHEEL_STEP) return;
      resize(id, turned < 0 ? 'larger' : 'smaller');
      turned = 0;
    }, { passive: false });
  }, []);

  const press = (e: React.PointerEvent) => {
    const target = e.target as Element;
    if (target.closest('.floating')) return;
    if (menu) desk.set({ menu: null });
    const id = panelAt(target);
    if (id && e.button === 0 && !onScrollbar(e)) grab(id, e);
  };
  const showMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const id = panelAt(e.target);
    if (id && !moving) desk.set({ menu: { id, x: e.clientX, y: e.clientY }, toast: null });
  };

  return (
    <div className="desk" style={themeStyle(theme)} data-locked={locked || undefined} onPointerDown={press} onContextMenu={showMenu}
      onClickCapture={(e) => { if (wasDrag()) { e.preventDefault(); e.stopPropagation(); } }} onDragStart={(e) => e.preventDefault()}>
      {shown.map(({ panel, rect, z }) => {
        const held = moving?.id === panel.id, { x, y } = held ? moving : rect;
        return <PanelBox key={panel.id} panel={panel} look={look} x={x} y={y} width={rect.width} height={rect.height} z={z} held={held} />;
      })}
      {moving && <><i className="snap" data-upright style={{ left: moving.lines.x }} hidden={moving.lines.x === undefined} /><i className="snap" style={{ top: moving.lines.y }} hidden={moving.lines.y === undefined} /></>}
      <AnimatePresence>{menu && <DeskMenu key={`${menu.id} ${menu.x} ${menu.y}`} menu={menu} />}</AnimatePresence>
      <AnimatePresence>{toast && <Message key={toast.id ?? toast.text} toast={toast} anchor={toast.at} edge={roomier(toast.at)} close={() => desk.set({ toast: null })} />}</AnimatePresence>
    </div>
  );
}

const panelAt = (target: EventTarget | null) => (target as Element | null)?.closest?.<HTMLElement>('.desk-panel')?.dataset.id;

/** Whoever pulls at a scrollbar wants to scroll. */
function onScrollbar({ target, clientX }: React.PointerEvent) {
  const element = target as HTMLElement;
  return element.matches('.note-body[data-scrolls]') && clientX > element.getBoundingClientRect().left + element.clientWidth * element.currentCSSZoom;
}

interface BoxProps extends Rect { panel: DeskPanel; look: Theme; z: number; held: boolean }

/** One panel: its place in real pixels, and what it shows made as large as it was wished for. */
const PanelBox = memo(function PanelBox({ panel, look, x, y, width, height, z, held }: BoxProps) {
  const { id, kind, size, bare } = panel, Content = contentOf[kind];
  const [ground, setGround] = useState<number>(); // how bright it is, once it has been painted
  const dark = useRef(false), ready = bare || ground !== undefined;
  dark.current = !bare && isBright(look, ground ?? 0, dark.current);
  const area = expand({ x, y, width, height }, bare ? 0 : reach(look, size)), lying = useRef(area);
  if (!held) lying.current = area; // while it is dragged the window is everywhere anyway
  useArea(lying.current);
  return (
    <section className="desk-panel" data-id={id} data-kind={kind} data-bare={bare || undefined} data-bright={dark.current || undefined}
      data-held={held || undefined} data-waiting={!ready || undefined} style={{ ...inkOn(look, dark.current, bare), left: x, top: y, width, height, zIndex: held ? 1000 : z } as CSSProperties}>
      {!bare && <Frame look={look} scale={size} x={x} y={y} width={width} height={height} onReady={setGround} />}
      <div className="desk-inside" style={{ width: WIDTH, height: height / size, zoom: size }}><Content panel={panel} /></div>
    </section>
  );
}, (a, b) => a.look === b.look && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height && a.z === b.z && a.held === b.held
  && JSON.stringify(a.panel) === JSON.stringify(b.panel));
