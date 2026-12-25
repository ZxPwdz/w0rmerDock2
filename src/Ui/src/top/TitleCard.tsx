// The whole title of a window, for one that is cut off on its button.
import { useRef, useState } from 'react';
import { Floating } from '../menu/Floating';
import type { OneWindow } from '../open/choice';
import { GAP, HEIGHT } from './layout';

/** How long the mouse rests on a button until its title shows. The next ones follow at once. */
const RESTS = 450, STILL = 300;

/** Which window's title is to show. "over" is told what the mouse is on, or null. */
export function useTitled() {
  const [id, setId] = useState<number | null>(null), timer = useRef(0), at = useRef<HTMLElement | null>(null), left = useRef(-Infinity);
  const over = (button: HTMLElement | null) => {
    if (button === at.current) return;
    at.current = button;
    clearTimeout(timer.current);
    if (id !== null) left.current = performance.now();
    if (!button || !isCut(button)) return setId(null);
    const show = () => setId(Number(button.dataset.id));
    if (performance.now() - left.current < STILL) show();
    else timer.current = window.setTimeout(show, RESTS);
  };
  return { id, over };
}

const isCut = (button: HTMLElement) => {
  const title = button.querySelector('span');
  return !title || title.scrollWidth > title.clientWidth;
};

export function TitleCard({ windows, buttons, id }: { windows: OneWindow[]; buttons: { x: number; width: number }[]; id: number }) {
  const i = windows.findIndex((w) => w.window.id === id);
  if (i < 0) return null;
  const { app, window } = windows[i];
  return <Floating anchor={{ ...buttons[i], y: 0, height: GAP + HEIGHT }} edge="top" gap={7} className="title">{window.title || app.name}</Floating>;
}
