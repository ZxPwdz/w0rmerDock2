import { useEffect, useState } from 'react';
import { Floating } from '../menu/Floating';
import { MenuList, type Entry } from '../menu/MenuList';
import { onTop } from '../open/bars';
import { entriesForOpen } from '../open/entries';
import { useListed } from '../open/listed';
import type { Theme } from '../theme/theme';
import { ownEntries } from './entries';
import { closeMenu, sayAt, top } from './store';

const tryOn = (look: Theme | null) => { if (top.get().trying !== look) top.set({ trying: look }); };
const undress = () => tryOn(null);

/** The menu of a window, or of the bar itself. On a full bar there is hardly a spot left that means the bar, so a window's menu leads there too. */
export function TopMenu({ menu: { on, at } }: { menu: NonNullable<ReturnType<typeof top.get>['menu']> }) {
  useListed();
  const [entries] = useState((): Entry[] => {
    const own = ownEntries(tryOn);
    return on ? [...entriesForOpen(on.app, { bar: onTop, say: sayAt(at), window: on.window }), 'line', { label: 'This bar', more: () => ownEntries(tryOn) }] : own;
  });
  useEffect(() => undress, []);
  return (
    <Floating anchor={at} edge="top" gap={7} className="menu">
      <MenuList entries={entries} close={closeMenu} onLeave={undress} />
    </Floating>
  );
}
