import { useId, useLayoutEffect } from 'react';
import { host } from '../bridge/host';
import type { Rect } from './layout';

// The window only exists where something is drawn; everywhere else the mouse reaches the desktop. So every part of the
// dock reports its area for as long as it is on screen, its glow or shadow included. So do the panels on the desktop,
// which are a page and a window of their own.

const areas = new Map<string, Rect>();
let bar: Rect | null = null;
let panels: Rect[] | null = null;
let planned = false;
let sent = '';

export const whole = ({ x, y, width, height }: Rect) => {
  const left = Math.floor(x), top = Math.floor(y);
  return [left, top, Math.ceil(x + width) - left, Math.ceil(y + height) - top];
};

function send() {
  planned = false;
  const rects = [...areas.values()].map(whole);
  const desk = panels && { rects, panels: panels.map(whole) }, dock = { rects, bar: bar ? whole(bar) : undefined };
  const text = JSON.stringify(desk ?? dock);
  if (text === sent) return;
  sent = text;
  if (desk) void host.call('desk.areas', desk);
  else void host.call('dock.areas', dock);
}

function plan() {
  if (planned) return;
  planned = true;
  queueMicrotask(send);
}

export function setArea(name: string, area: Rect | null) {
  if (area) areas.set(name, area);
  else areas.delete(name);
  plan();
}

/** The body of the bar itself, which decides whether another window covers the dock. */
export function setBar(area: Rect) {
  bar = area;
  plan();
}

/** Where the bar is right now, for whoever wants to stay out of its way. */
export const barNow = () => bar;

/** On the page of the desktop panels: their bodies, which decide whether anybody can see them. */
export function setPanels(list: Rect[]) {
  panels = list;
  plan();
}

/** The area of something that comes and goes. Each has its own: a menu that is fading out must not take the next one's with it. */
export function useArea(area: Rect | null) {
  const owner = useId();
  useLayoutEffect(() => setArea(owner, area), [owner, area?.x, area?.y, area?.width, area?.height]);
  useLayoutEffect(() => () => setArea(owner, null), [owner]);
}
