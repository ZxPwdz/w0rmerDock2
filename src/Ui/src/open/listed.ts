// What is open at the moment a menu or a page of settings asks for it. Only a bar that shows it is told about every change.
import { useEffect } from 'react';
import { host, type OpenApp } from '../bridge/host';
import { createStore } from '../model/createStore';

const listed = createStore<{ apps: OpenApp[] }>({ apps: [] });

const look = () => void host.call('open.list').then((apps) => listed.set({ apps: apps ?? [] }));

export const listedNow = () => listed.get().apps;

/** Asks once, and again when the window is used again after a while. Whoever calls this is drawn again with the answer. */
export function useListed(wanted = true): OpenApp[] {
  useEffect(() => {
    if (!wanted) return;
    look();
    addEventListener('focus', look);
    return () => removeEventListener('focus', look);
  }, [wanted]);
  return listed.use((s) => s.apps);
}
