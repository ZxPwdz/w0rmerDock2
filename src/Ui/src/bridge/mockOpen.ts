// The open windows of the stand-in for the program: a few examples for the address "?open". What is done to them shows, as it does on a real PC.
import type { Calls, OpenApp } from './host';

const program = (id: string, name: string, windows: OpenApp['windows'], items: string[] = []): OpenApp => ({ id, name, picture: `apps?${encodeURIComponent(name)}`, windows, items });

export const openExamples = (): OpenApp[] => [
  program('explorer.exe', 'Folders', [{ id: 11, title: 'Downloads' }, { id: 12, title: 'Pictures from the summer' }]),
  program('brave.exe', 'Brave Browser', [
    { id: 21, title: 'How to make a cup of tea, step by step, with pictures and everything you need - Brave', front: true },
    { id: 22, title: 'Weather for the weekend - Brave' },
  ], ['browser']),
  program('code.exe', 'Visual Studio Code', [{ id: 31, title: 'layout.ts - w0rmerDock - Visual Studio Code' }]),
  program('discord.exe', 'Discord', [{ id: 41, title: 'Discord', calls: true }]),
  program('windowsterminal.exe', 'Terminal', [{ id: 51, title: 'npm run dev' }]),
  program('notepad.exe', 'Notepad', [{ id: 61, title: 'Shopping list - Notepad', away: true }]),
  program('Microsoft.WindowsCalculator_8wekyb3d8bbwe!App', 'Calculator', [{ id: 71, title: 'Calculator', away: true }]),
];

type OpenCalls = { [M in keyof Calls as M extends `open.${string}` ? M : never]: (args: Exclude<Calls[M][0], void>) => Calls[M][1] };

export function createOpen(open: OpenApp[], tell: (open: OpenApp[]) => void) {
  let next = 100;
  const change = (to: OpenApp[]) => { open = to.filter((app) => app.windows.length); queueMicrotask(() => tell(open)); };
  /** Brings a window to the front, and takes the one that was there out of it. None if there is no such window. */
  const front = (id: number) => open.map((app) => ({
    ...app, windows: app.windows.map(({ front, ...w }) => (w.id === id ? { ...w, front: true, away: undefined, calls: undefined } : w)),
  }));

  const answers: OpenCalls = {
    'open.list': () => open,
    'open.show': ({ window }) => {
      const isThere = open.some((app) => app.windows.some((w) => w.id === window && w.front));
      change(isThere ? front(0).map((app) => ({ ...app, windows: app.windows.map((w) => (w.id === window ? { ...w, away: true } : w)) })) : front(window));
    },
    'open.close': ({ windows }) => { change(open.map((app) => ({ ...app, windows: app.windows.filter((w) => !windows.includes(w.id)) }))); return undefined; },
    'open.another': ({ app }) => {
      const id = next++;
      open = open.map((a) => (a.id === app ? { ...a, windows: [...a.windows, { id, title: a.name }] } : a));
      change(front(id));
      return undefined;
    },
    'open.keep': ({ app }) => {
      const kept = open.find((a) => a.id === app);
      return kept && { id: `kept ${app}`, kind: 'app', name: kept.name, target: `C:\\Apps\\${app}` };
    },
  };
  return { answers, now: () => open };
}
