// The panels as they are saved: a list, the last one in front.
import { panelKinds, type DeskPanel } from '../model/config';

const labelOf = (panel: DeskPanel) => panelKinds.find(([kind]) => kind === panel.kind)![1].toLowerCase();

/** A newer version may have saved kinds that this one does not know. They are left alone. */
export const known = (panels: DeskPanel[]) => panels.filter((p) => panelKinds.some(([kind]) => kind === p.kind));

/** The list with some of its panels put back to where they were in it. What has happened to the others since then stays. */
export const putBack = (now: DeskPanel[], gone: DeskPanel[], before: DeskPanel[]): DeskPanel[] => [
  ...before.flatMap((p) => now.find((n) => n.id === p.id) ?? (gone.includes(p) ? p : [])),
  ...now.filter((n) => !before.some((p) => p.id === n.id)),
];

/** What to say about panels that have just been removed. */
export const farewell = (gone: DeskPanel[]) =>
  gone.length === 1 ? `Removed the ${labelOf(gone[0])} panel` : `Removed ${gone.length} ${gone.every((p) => p.kind === 'note') ? 'note ' : ''}panels`;
