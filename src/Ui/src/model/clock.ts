// One clock for everything that shows the time. It wakes up once a minute, and not at all while nothing shows it.
import { useEffect } from 'react';
import { host } from '../bridge/host';
import { createStore } from './createStore';

const { set, use } = createStore({ now: new Date() });
const MINUTE = 60_000;
let timer = 0, watchers = 0;

function tick() {
  clearTimeout(timer);
  set({ now: new Date() });
  timer = window.setTimeout(tick, MINUTE - (Date.now() % MINUTE) + 20);
}

// Timers stand still while the PC sleeps.
host.on('state', (change) => { if (change.paused === false && watchers) tick(); });

/** The time, to the minute. */
export function useNow(wanted = true): Date {
  useEffect(() => {
    if (!wanted) return;
    if (!watchers++) tick();
    return () => { if (!--watchers) clearTimeout(timer); };
  }, [wanted]);
  return use((s) => s.now);
}

export function timeOf(now: Date, hours24: boolean) {
  const hours = now.getHours();
  return { hours: hours24 ? String(hours).padStart(2, '0') : String(hours % 12 || 12), minutes: String(now.getMinutes()).padStart(2, '0'), half: hours < 12 ? 'AM' : 'PM' };
}
