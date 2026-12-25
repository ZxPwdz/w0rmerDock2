// Which of the programs that are open show on a bar. The dock and the bar at the top of the screen each have their own choice.
import type { OpenApp, OpenWindow } from '../bridge/host';
import type { Item, OpenChoice, OpenFilter } from '../model/config';

/** What somebody has decided about a program counts, and "others" speaks for all the rest. */
export const allows = ({ apps, others }: OpenFilter, id: string) => apps.find((a) => a.id === id)?.show ?? others;

/** Those that show, in the order in which they were opened. */
export const shownOf = (open: OpenApp[], filter: OpenFilter) => open.filter((app) => app.windows.length > 0 && allows(filter, app.id));

/** Whether it has an icon of its own on the bar. One inside a folder doesn't count, because nobody sees it there. */
export const hasIcon = (app: OpenApp, items: Item[]) => items.some((item) => app.items.includes(item.id));

export interface OneWindow { app: OpenApp; window: OpenWindow }

/** Each window by itself, those of one program side by side. */
export const eachWindow = (open: OpenApp[]): OneWindow[] => open.flatMap((app) => app.windows.map((window) => ({ app, window })));

/** What was decided so far, and this. A program keeps its place in the list when somebody changes their mind about it. */
export function decide({ apps }: OpenFilter, { id, name }: { id: string; name: string }, show: boolean): OpenChoice[] {
  const choice = { id, name, show };
  return apps.some((a) => a.id === id) ? apps.map((a) => (a.id === id ? choice : a)) : [...apps, choice];
}

/** Takes back what was decided about a program since "before". */
export const undecide = ({ apps }: OpenFilter, id: string, before: OpenChoice[]): OpenChoice[] => {
  const old = before.find((a) => a.id === id);
  return apps.flatMap((a) => (a.id !== id ? [a] : old ? [old] : []));
};

/** A program one can decide about. */
export interface Choice extends OpenChoice { picture?: string }

/** All of them: what is open right now, and what was decided about before and isn't open. */
export function choicesOf(filter: OpenFilter, open: OpenApp[]): { now: Choice[]; before: Choice[] } {
  return {
    now: open.map(({ id, name, picture }) => ({ id, name, picture, show: allows(filter, id) })),
    before: filter.apps.filter((a) => !open.some((app) => app.id === a.id)).sort((a, b) => a.name.localeCompare(b.name)),
  };
}
