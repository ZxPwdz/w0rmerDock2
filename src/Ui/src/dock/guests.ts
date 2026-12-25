// Programs that are open and have no icon of their own on the bar. They stand behind the user's icons for as long as they have a window.
import type { OpenApp } from '../bridge/host';
import type { Config, Item } from '../model/config';
import { hasIcon, shownOf } from '../open/choice';

/** What stands between them and the user's own icons. It comes and goes with them. */
export const BEHIND: Item = { id: 'open', kind: 'divider', name: '' };

const idOf = (app: OpenApp) => `open ${app.id}`;

/** The program such an icon stands for. */
export const guestIn = (open: OpenApp[], id: string) => open.find((app) => idOf(app) === id);

let before: Item[] = [];

/** The same list as before for as long as nothing has changed that the bar is made of: titles change all the time. */
export function guestsOf({ open, config }: { open: OpenApp[]; config: Pick<Config, 'items' | 'open'> }): Item[] {
  const now = shownOf(open, config.open).filter((app) => !hasIcon(app, config.items)).map((app): Item => ({ id: idOf(app), kind: 'open', name: app.name, picture: app.picture }));
  if (JSON.stringify(now) !== JSON.stringify(before)) before = now;
  return before;
}

/** What the icon tells about the windows, and how many there are: "calls 3". A window that calls matters more than one in use. */
export function marksOf(open: OpenApp[], id: string): string {
  const windows = guestIn(open, id)?.windows ?? [];
  const state = windows.some((w) => w.calls) ? 'calls' : windows.some((w) => w.front) ? 'front' : windows.length && windows.every((w) => w.away) ? 'away' : '';
  return `${state} ${windows.length}`;
}
