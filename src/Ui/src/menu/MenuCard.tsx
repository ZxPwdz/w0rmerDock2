import { useEffect, useState } from 'react';
import { ui, type Menu } from '../dock/ui';
import { getState, setState, useStore } from '../model/store';
import { useListed } from '../open/listed';
import { Floating } from './Floating';
import { MenuList } from './MenuList';
import { entriesFor } from './entries';

/** A look that was only being tried on goes back in the wardrobe. */
const undress = () => { if (getState().preview) setState({ preview: null }); };

export function MenuCard({ menu }: { menu: Menu }) {
  const edge = useStore((s) => s.config.edge);
  const [entries] = useState(() => entriesFor(menu));
  useListed(menu.kind === 'bar'); // some of its pages list what is open
  useEffect(() => undress, []);
  return (
    <Floating anchor={menu.anchor} edge={edge} className="menu">
      <MenuList entries={entries} close={() => ui.set({ menu: null })} onLeave={undress} />
    </Floating>
  );
}
