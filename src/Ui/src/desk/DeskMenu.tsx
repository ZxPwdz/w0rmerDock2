// The right-click menu of a panel. It is made of the same parts as the dock's.
import { useState } from 'react';
import { host } from '../bridge/host';
import { whole } from '../dock/areas';
import { Floating } from '../menu/Floating';
import { MenuList, type Entry } from '../menu/MenuList';
import type { DeskPanel } from '../model/config';
import { getState } from '../model/store';
import { change, find, listNotes, lockAll, newNote, openNote, openTaskManager, placeOf, remove, resize } from './actions';
import { useLatest } from './sheets';
import { desk, roomier } from './store';

const sizes: [name: string, size: number][] = [['Tiny', 0.6], ['Small', 0.8], ['Normal', 1], ['Large', 1.25], ['Huge', 1.6]];

const sizesOf = (id: string) => (): Entry[] => [
  { label: 'Larger', hint: 'Ctrl + wheel', stay: true, act: () => resize(id, 'larger') },
  { label: 'Smaller', stay: true, act: () => resize(id, 'smaller') },
  'line',
  ...sizes.map(([label, size]) => ({ label, hint: `${size * 100} %`, stay: true, checked: find(id)?.size === size, act: () => resize(id, size) })),
];

/** What is special about its kind. */
function special(panel: DeskPanel, notes: ReturnType<typeof useLatest>): Entry[] {
  if (panel.kind === 'system' || panel.kind === 'network') return [{ label: 'Open the Task Manager', strong: true, act: () => openTaskManager(placeOf(panel)) }, 'line'];
  if (panel.kind !== 'note') return [];
  const choices = (): Entry[] => (notes ?? []).map((n) => ({ label: n.name, hint: n.folder || undefined, checked: n.id === panel.note, act: () => change(panel.id, { note: n.id }) }));
  return [
    { label: panel.note ? 'Open the note' : 'Open the notes', strong: true, act: () => openNote(panel.note) },
    ...(notes?.length ? [{ label: panel.note ? 'Show another note' : 'Show a note', more: choices }] : []),
    ...(panel.note ? [{ label: 'Show all notes', act: () => listNotes(panel.id) }] : []),
    { label: 'New note', act: () => void newNote(panel) },
    'line',
  ];
}

export function DeskMenu({ menu }: { menu: NonNullable<ReturnType<typeof desk.get>['menu']> }) {
  const [panel] = useState(() => find(menu.id)), notes = useLatest(panel?.kind === 'note');
  if (!panel) return null;
  const { id } = panel, anchor = { x: menu.x, y: menu.y, width: 0, height: 0 };
  const entries: Entry[] = [
    ...special(panel, notes),
    { label: 'Without a frame', checked: panel.bare, act: () => change(id, { bare: panel.bare ? undefined : true }) },
    { label: 'Size', more: sizesOf(id) },
    { label: 'Lock all in place', checked: getState().config.deskLocked, act: lockAll },
    'line',
    { label: 'Remove', danger: true, act: () => remove(id) },
  ];
  return (
    <Floating anchor={anchor} edge={roomier(anchor)} gap={6} className="menu"
      onPlaced={(at) => { if (desk.get().menu === menu) void host.call('desk.menu', { at: whole(at) }); }}>
      <MenuList entries={entries} close={() => desk.set({ menu: null })} />
    </Floating>
  );
}
