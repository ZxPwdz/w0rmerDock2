// What can be chosen about the bar at the top of the screen, in its own menu and in the dock's.
import type { Entry } from '../menu/MenuList';
import type { TopBar } from '../model/config';
import { getState, saveConfig } from '../model/store';
import { onTop } from '../open/bars';
import { programEntries } from '../open/entries';
import { listedNow } from '../open/listed';
import { lookGroups, type Theme } from '../theme/theme';

/** Shows a look without choosing it. */
type TryOn = (look: Theme | null) => void;

const now = () => getState().config.top;
export const change = (to: Partial<TopBar>) => saveConfig({ top: { ...now(), ...to } });

/** Where a look can't be tried on, the menu stays open instead, to see it on the bar and choose again. */
const looks = (tryOn?: TryOn) => (): Entry[] => {
  const entry = (label: string, theme: string, look?: Theme): Entry =>
    ({ label, look, checked: now().theme === theme, stay: !tryOn, onEnter: () => tryOn?.(look ?? null), act: () => { change({ theme }); tryOn?.(null); } });
  return [
    entry('As the dock', ''),
    ...lookGroups(getState().themes).flatMap(({ title, special, looks }): Entry[] => [{ title, special }, ...looks.map((look) => entry(look.name, look.id, look))]),
  ];
};

const settings = (tryOn?: TryOn): Entry[] => [
  { label: 'Look', more: looks(tryOn) },
  { label: 'Open windows', more: () => programEntries(onTop, listedNow()) },
  { label: 'Only as wide as needed', stay: !tryOn, checked: now().narrow, act: () => change({ narrow: !now().narrow }) },
  { label: 'Hide until needed', stay: !tryOn, checked: now().autoHide, act: () => change({ autoHide: !now().autoHide }) },
];

/** The bar's own menu. */
export const ownEntries = (tryOn: TryOn): Entry[] => [...settings(tryOn), 'line', { label: 'Switch it off', act: () => change({ on: false }) }];

/** The page in the dock's menu. */
export const topEntries = (): Entry[] => [{ label: 'Show it', stay: true, checked: now().on, act: () => change({ on: !now().on }) }, 'line', ...settings()];
