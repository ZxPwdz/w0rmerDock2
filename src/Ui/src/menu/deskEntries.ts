// The part of the dock's menu that puts panels on the desktop. They live on a page and in a window of their own, see desk/.
import { remembered } from '../desk/contents';
import { farewell, known, putBack } from '../desk/list';
import { freeSpot, rectOf, sizeOf } from '../desk/place';
import { barNow } from '../dock/areas';
import type { Rect } from '../dock/layout';
import { showToast } from '../dock/ui';
import { newId, panelKinds, type DeskPanel, type PanelKind } from '../model/config';
import { getState, saveConfig } from '../model/store';
import type { Entry } from './MenuList';

const saved = () => getState().config.desk;
const save = (desk: DeskPanel[]) => saveConfig({ desk });

/** Kept free around the dock: its icons grow and show their names towards the middle of the screen, and its look glows. */
const AROUND = { icons: 60, side: 24 };

/** Where the dock is on the whole screen. Its own window is only a strip along the edge. */
function dockPlace(screenHeight: number): Rect[] {
  const bar = barNow();
  if (!bar) return [];
  const y = getState().config.edge === 'top' ? bar.y : bar.y + screenHeight - innerHeight - AROUND.icons;
  return [{ x: bar.x - AROUND.side, y, width: bar.width + 2 * AROUND.side, height: bar.height + AROUND.icons }];
}

function add(kind: PanelKind) {
  const height = Math.max(innerHeight, screen.availHeight), contents = remembered(), panel = { id: newId(), kind, size: 1, x: 0, y: 0 };
  const taken = [...dockPlace(height), ...known(saved()).map((p) => rectOf(p, contents))];
  save([...saved(), { ...panel, ...freeSpot(sizeOf(panel, contents), taken, { width: innerWidth, height }) }]);
}

function remove(gone: DeskPanel[]) {
  const before = saved();
  if (!gone.length) return;
  save(before.filter((p) => !gone.includes(p)));
  showToast(farewell(gone), { actions: [{ label: 'Undo', act: () => save(putBack(saved(), gone, before)) }] });
}

/** Always as many entries, so that none of them moves away from under the mouse while one tries them. */
export const deskPanels = (): Entry[] => [
  ...panelKinds.map(([kind, label]) => {
    const there = saved().filter((p) => p.kind === kind);
    return { label, stay: true, checked: there.length > 0, act: () => (there.length ? remove(there) : add(kind)) };
  }),
  'line',
  { label: 'Another note', stay: true, act: () => add('note') },
  { label: 'Lock all in place', stay: true, checked: getState().config.deskLocked, act: () => saveConfig({ deskLocked: !getState().config.deskLocked }) },
  'line',
  { label: 'Remove all', danger: true, act: () => remove(known(saved())) },
];
