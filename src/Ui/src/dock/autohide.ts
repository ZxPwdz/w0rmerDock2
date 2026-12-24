// A dock that hides slides over the edge of the screen and leaves a thin line there. Resting the mouse on the line, or
// dragging a file onto it, calls the dock back. Everything here answers to the mouse; nothing keeps looking for it.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ui } from './ui';

/** How long the dock stays after the mouse has left, and when it has only just started to hide. */
const STAYS = 700, STAYS_AT_FIRST = 2500;
/** The mouse often crosses the line on its way to the taskbar. Only one that rests on it means the dock. */
const RESTS = 130;
/** How long the slide takes, see dock.css. */
const SLIDE = 280;

let timer = 0, planned: boolean | null = null;

function plan(near: boolean, after: number) {
  if (planned === near) return;
  clearTimeout(timer);
  planned = null;
  if (ui.get().near === near) return;
  if (!after) return ui.set({ near });
  planned = near;
  timer = window.setTimeout(() => { planned = null; ui.set({ near }); }, after);
}

export const mouseIsHere = (hidden: boolean) => plan(true, hidden ? RESTS : 0);
export const mouseIsGone = () => plan(false, STAYS);
export const comeBack = () => plan(true, 0);

/** "away" as soon as the dock starts to slide out, "gone" once it is out of sight. "busy" keeps it where it is. */
export function useAutoHide(on: boolean, busy: boolean): { away: boolean; gone: boolean } {
  const near = ui.use((s) => s.near);
  const away = on && !near && !busy;
  const [out, setOut] = useState(false);

  useEffect(() => {
    if (!on) return;
    comeBack(); // whoever has just switched it on sees where the dock goes
    plan(false, STAYS_AT_FIRST);
  }, [on]);

  const wasBusy = useRef(busy);
  useLayoutEffect(() => {
    if (on && wasBusy.current && !busy) {
      comeBack(); // it does not vanish in the moment a menu closes
      if (!document.querySelector('.dock:hover')) mouseIsGone();
    }
    wasBusy.current = busy;
  }, [busy, on]);

  useEffect(() => {
    if (!away) return setOut(false);
    const wait = window.setTimeout(() => setOut(true), SLIDE);
    return () => clearTimeout(wait);
  }, [away]);

  return { away, gone: away && out };
}
