// Moves a panel with the mouse. It is drawn to the edges and the other panels unless Alt is held, and never leaves the screen.
import type { Point } from '../dock/geometry';
import type { Rect } from '../dock/layout';
import { currentRoom } from '../dock/room';
import { getState } from '../model/store';
import { contentsNow, drop, find, placeOf } from './actions';
import { known } from './list';
import { inside, snap } from './place';
import { desk } from './store';

const START = 5; // pixels before a press counts as a drag

let press: { id: string; from: Point; rect: Rect; others: Rect[]; pointer: number; root: Element } | null = null;
let moved = false;
addEventListener('pointerdown', () => { moved = false; }, true);

/** The button went down on a panel. What follows is a click on something in it or, unless they are locked, a drag. */
export function grab(id: string, e: React.PointerEvent) {
  const panel = find(id);
  if (!panel || press || getState().config.deskLocked) return;
  const contents = contentsNow(), others = known(getState().config.desk).filter((p) => p.id !== id);
  press = { id, from: { x: e.clientX, y: e.clientY }, rect: placeOf(panel, contents), others: others.map((p) => placeOf(p, contents)), pointer: e.pointerId, root: e.currentTarget };
  addEventListener('pointermove', onMove);
  addEventListener('pointerup', onUp);
  addEventListener('pointercancel', cancel);
}

/** Whether the click that has just come was the end of a drag. */
export const wasDrag = () => moved;

function onMove(e: PointerEvent) {
  if (!press || e.pointerId !== press.pointer) return;
  const { id, from, rect, others, pointer, root } = press, by = { x: e.clientX - from.x, y: e.clientY - from.y };
  if (!desk.get().moving) {
    if (Math.hypot(by.x, by.y) < START) return;
    root.setPointerCapture(pointer); // or a button below the mouse would light up on the way
    moved = true;
  }
  if (!find(id)) return cancel(); // gone in the meantime
  const room = currentRoom(), free = inside({ ...rect, x: rect.x + by.x, y: rect.y + by.y }, room);
  const { lines, ...drawn } = e.altKey ? { ...free, lines: {} } : snap(free, others, room);
  const { x, y } = inside({ ...rect, ...drawn }, room);
  desk.set({ moving: { id, x, y, lines: { x: x === drawn.x ? lines.x : undefined, y: y === drawn.y ? lines.y : undefined } }, menu: null, toast: null });
}

function onUp(e: PointerEvent) {
  if (!press || e.pointerId !== press.pointer) return;
  const { moving } = desk.get(), { id } = press;
  forget();
  if (moving) drop(id, moving);
}

/** Esc, or the panel is gone: it goes back to where it was. */
export const cancel = () => forget();

function forget() {
  if (!press) return;
  const { root, pointer } = press;
  press = null;
  removeEventListener('pointermove', onMove);
  removeEventListener('pointerup', onUp);
  removeEventListener('pointercancel', cancel);
  if (root.hasPointerCapture(pointer)) root.releasePointerCapture(pointer);
  if (desk.get().moving) desk.set({ moving: null });
}
