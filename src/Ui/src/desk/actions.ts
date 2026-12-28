// Everything that can be done to the panels on the desktop, by dragging, with the wheel or from their menu.
import { host } from '../bridge/host';
import type { Point } from '../dock/geometry';
import type { Rect } from '../dock/layout';
import { currentRoom } from '../dock/room';
import type { DeskPanel } from '../model/config';
import { getState, saveConfig } from '../model/store';
import { farewell, known, putBack } from './list';
import { inside, rectOf, resized, STEP, type Contents } from './place';
import { drivesOf, getReadings, hasGraphics } from './readings';
import { desk, say } from './store';

const saved = () => getState().config.desk;
const save = (desk: DeskPanel[]) => saveConfig({ desk });
const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));

export const find = (id: string) => known(saved()).find((p) => p.id === id);

export const contentsNow = (): Contents =>
  ({ drives: drivesOf(getReadings()), graphics: hasGraphics(getReadings()), notes: desk.get().notes });

/** Where a panel is drawn. On a screen that has become smaller that is not where it was put, and it is not forgotten. */
export const placeOf = (panel: DeskPanel, contents = contentsNow(), room = currentRoom()): Rect => inside(rectOf(panel, contents), room);

export const change = (id: string, to: Partial<DeskPanel>) => save(saved().map((p) => (p.id === id ? { ...p, ...to } : p)));

/** Lets a panel go at this spot. It then lies in front of the others. */
export function drop(id: string, { x, y }: Point) {
  const panel = saved().find((p) => p.id === id);
  if (panel) save([...saved().filter((p) => p !== panel), { ...panel, x, y }]);
}

export function resize(id: string, to: 'larger' | 'smaller' | number) {
  const panel = find(id);
  if (!panel) return;
  const next = resized(panel, typeof to === 'number' ? to : panel.size + (to === 'larger' ? STEP : -STEP), contentsNow(), currentRoom());
  if (next.size !== panel.size) change(id, next);
  say(placeOf(next), `Size ${Math.round(next.size * 100)} %`, { id: 'size', seconds: 1.4, actions: [] });
}

export function remove(id: string) {
  const panel = find(id), before = saved();
  if (!panel) return;
  const { x, y, width, height } = placeOf(panel);
  save(before.filter((p) => p !== panel));
  // Where it was, because that is where one looks.
  say({ x, y, width, height: Math.max(0, height / 2 - 30) }, farewell([panel]), {
    actions: [{ label: 'Undo', act: () => save(putBack(saved(), [panel], before)) }],
  });
}

export const lockAll = () => saveConfig({ deskLocked: !getState().config.deskLocked });

export const openTaskManager = (at: Rect) =>
  void host.call('app.taskManager').then((problem) => { if (problem) say(at, problem); });

// ---- notes ----------------------------------------------------------------------------------------------------------

export const openNote = (id?: string) => void host.call('notes.open', { id });

/** Shows all notes in a panel again instead of one. */
export const listNotes = (panel: string) => change(panel, { note: undefined });

/** An empty note for this panel, open to be written. */
export async function newNote(panel: DeskPanel) {
  try {
    const { id } = await host.call('notes.create', { folder: '', name: 'New note', text: '' });
    change(panel.id, { note: id });
    openNote(id);
  } catch (e) {
    say(placeOf(panel), reason(e));
  }
}
