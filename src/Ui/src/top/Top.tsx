import { AnimatePresence } from 'motion/react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { host, type OpenApp } from '../bridge/host';
import { inkOn, isBright } from '../desk/look';
import { setBar, useArea } from '../dock/areas';
import { comeBack, mouseIsGone, mouseIsHere, useAutoHide } from '../dock/autohide';
import { union } from '../dock/geometry';
import type { Rect } from '../dock/layout';
import { useRoom } from '../dock/room';
import { Message } from '../menu/Message';
import { getState, useStore } from '../model/store';
import { eachWindow, shownOf } from '../open/choice';
import { themeStyle } from '../plate/Plate';
import { reach } from '../theme/theme';
import { Ground } from './Ground';
import { GAP, HEIGHT, layoutTop, wishes } from './layout';
import { chosenFor, SCALE, topLook } from './look';
import { closeMenu, openMenu, sayAt, top } from './store';
import { textWidth } from './text';
import { TitleCard, useTitled } from './TitleCard';
import { TopMenu } from './TopMenu';
import { WindowButton } from './WindowButton';
import './top.css';

/** The line that the bar leaves when it hides. Short, because the corners of the screen are where windows have their own buttons. */
const LINE = { width: 320, height: 10 };
/** How long buttons and the bar need to move to another place, see top.css. */
const MOVES = 220;

export function Top() {
  const config = useStore((s) => s.config.top), calm = useStore((s) => s.config.animations === 0);
  const chosen = useStore(chosenFor), trying = top.use((s) => s.trying), theme = trying ?? chosen;
  const menu = top.use((s) => s.menu), toast = top.use((s) => s.toast);
  const open = useOpen(), room = useRoom(), look = useMemo(() => topLook(theme), [theme]);

  const windows = useMemo(() => eachWindow(shownOf(open, config)), [open, config]);
  const font = `"${theme.font}", "Segoe UI", sans-serif`, before = useRef({ font, widths: new Map<number, number>() });
  const wished = useMemo(() => {
    const widths = wishes(windows.map(({ app, window }) => ({ id: window.id, title: window.title || app.name })), before.current.font === font ? before.current.widths : new Map(), (title) => textWidth(title, font));
    before.current = { font, widths };
    return [...widths.values()];
  }, [windows, font]);
  const { body, buttons } = useMemo(() => layoutTop(wished, room.width, config.narrow), [wished, room.width, config.narrow]);
  const front = windows.findIndex((w) => w.window.front);

  // ---- the frame, and ink that can be read on it ------------------------------------------------------------------------

  const [ground, setGround] = useState<number>(), [painted, setPainted] = useState(look), dark = useRef(false);
  dark.current = isBright(look, ground ?? 0, dark.current);

  // ---- out of the way until it is needed --------------------------------------------------------------------------------

  const { away, gone } = useAutoHide(config.autoHide, !!(menu || toast));
  useEffect(() => void host.call('dock.away', { on: gone }), [gone]);
  useEffect(() => void host.call('dock.raise', { on: menu !== null }), [menu !== null]);

  // ---- where the window has to exist ------------------------------------------------------------------------------------

  // While the graphics card prepares another look, the one before it is still there, and its light needs its room.
  const side = Math.max(reach(look, SCALE).side, reach(painted, SCALE).side), line = { x: Math.round((room.width - LINE.width) / 2), y: 0, ...LINE };
  // From the very edge of the screen, so that throwing the mouse up there hits a button.
  const strip = useBoth({ x: body.x - side, y: 0, width: body.width + 2 * side, height: GAP + HEIGHT + GAP });
  useLayoutEffect(() => setBar(gone ? line : body), [gone, body, room.width]);
  useArea(gone ? line : strip);

  // ---- the mouse ------------------------------------------------------------------------------------------------------

  useEffect(() => {
    // Windows sees the click elsewhere, and Esc while this page has no keyboard.
    host.on('dismiss', closeMenu);
    host.on('toast', (text) => { if (text) sayAt({ x: innerWidth / 2, y: 0, width: 0, height: GAP + HEIGHT })(text); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
  }, []);

  const pointed = useTitled();
  const windowAt = (target: EventTarget) => {
    const element = (target as Element).closest<HTMLElement>('.window'), i = element ? windows.findIndex((w) => w.window.id === Number(element.dataset.id)) : -1;
    return i < 0 ? null : { on: windows[i], at: { ...buttons[i], y: 0, height: GAP + HEIGHT } };
  };
  const point = (e: React.PointerEvent | null) => {
    if (config.autoHide && e) mouseIsHere(away);
    else if (config.autoHide) mouseIsGone();
    pointed.over(e && !menu && !away ? (e.target as Element).closest<HTMLElement>('.window') : null);
  };
  const press = (e: React.PointerEvent) => {
    if (away) return comeBack();
    pointed.over(null);
    if (!(e.target as Element).closest('.floating')) closeMenu();
  };
  const showMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const target = e.target as Element;
    if (away || target.closest('.floating') || e.clientY > GAP + HEIGHT) return;
    pointed.over(null);
    openMenu(windowAt(target) ?? { at: { x: e.clientX, y: 0, width: 0, height: GAP + HEIGHT } });
  };

  return (
    <div className="top dock" style={themeStyle(theme)} data-calm={calm || undefined} // "dock" is where autohide.ts looks for the mouse
      onPointerMove={point} onPointerLeave={() => point(null)} onPointerDown={press} onContextMenu={showMenu}>
      {config.autoHide && <i className="edge-line" data-shown={away || undefined} style={{ left: line.x, width: line.width }} />}
      <div className="bar" style={inkOn(look, dark.current)} data-bright={dark.current || undefined} data-waiting={ground === undefined || undefined} data-behind={painted !== look || undefined} data-away={away || undefined} data-gone={gone || undefined}>
        <Ground look={look} body={body} onReady={(brightness) => { setGround(brightness); setPainted(look); }} />
        <i className="lamp" data-shown={front >= 0 || undefined} style={lampAt(buttons[front])} />
        <AnimatePresence initial={false}>
          {windows.map(({ app, window }, i) => <WindowButton key={window.id} app={app} window={window} {...buttons[i]} />)}
        </AnimatePresence>
        {!windows.length && <p className="nothing" style={{ left: body.x, width: body.width }}>Nothing is open</p>}
      </div>
      <AnimatePresence>{menu && <TopMenu key={menu.nr} menu={menu} />}</AnimatePresence>
      <AnimatePresence>{pointed.id !== null && !menu && !away && <TitleCard key={pointed.id} windows={windows} buttons={buttons} id={pointed.id} />}</AnimatePresence>
      <AnimatePresence>{toast && <Message key={toast.text} toast={toast} anchor={toast.at} edge="top" close={() => top.set({ toast: null })} />}</AnimatePresence>
    </div>
  );
}

/** What is open. While nobody can see the bar, changes wait. */
function useOpen(): OpenApp[] {
  const now = useStore((s) => (s.paused ? null : s.open)), seen = useRef(getState().open);
  if (now) seen.current = now;
  return seen.current;
}

const lampAt = (button?: { x: number; width: number }): CSSProperties | undefined => button && { width: button.width, translate: `${button.x}px` };

/** Where it was and where it will be, until it has moved. */
function useBoth(to: Rect): Rect {
  const [from, setFrom] = useState(to), same = JSON.stringify(from) === JSON.stringify(to);
  useEffect(() => {
    if (same) return;
    const timer = window.setTimeout(() => setFrom(to), MOVES);
    return () => clearTimeout(timer);
  }, [to.x, to.width, same]);
  return same ? to : union(from, to);
}
