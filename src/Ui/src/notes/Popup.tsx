import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createStore } from '../model/createStore';
import { MenuList, type Entry } from '../menu/MenuList';

const menu = createStore<{ open: { x: number; y: number; entries: Entry[] } | null }>({ open: null });
const close = () => { if (menu.get().open) menu.set({ open: null }); };

/** Opens a menu at the mouse. */
export function openMenu(e: React.MouseEvent, entries: Entry[]) {
  e.preventDefault();
  e.stopPropagation();
  menu.set({ open: { x: e.clientX, y: e.clientY, entries } });
}

export function Popup() {
  const open = menu.use((s) => s.open), box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState({ left: 0, top: 0 });
  useLayoutEffect(() => {
    if (!open) return;
    const { offsetWidth: w, offsetHeight: h } = box.current!;
    setAt({ left: Math.max(6, Math.min(open.x, innerWidth - w - 6)), top: Math.max(6, Math.min(open.y, innerHeight - h - 6)) });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => { if (!box.current?.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    addEventListener('pointerdown', outside, true);
    addEventListener('keydown', key, true);
    addEventListener('blur', close);
    return () => { removeEventListener('pointerdown', outside, true); removeEventListener('keydown', key, true); removeEventListener('blur', close); };
  }, [open]);
  return open && <div ref={box} className="card menu popup" style={at} onContextMenu={(e) => e.preventDefault()}><MenuList key={`${open.x} ${open.y}`} entries={open.entries} close={close} /></div>;
}
