// The two bars that show what is open, as far as both are the same.
import type { OpenFilter } from '../model/config';
import { getState, saveConfig } from '../model/store';

/** Where the choice of programs of a bar is kept. */
export interface Chooser {
  filter: () => OpenFilter;
  save: (to: Partial<OpenFilter>) => void;
}

export const onDock: Chooser = {
  filter: () => getState().config.open,
  save: (to) => saveConfig({ open: { ...getState().config.open, ...to } }),
};

export const onTop: Chooser = {
  filter: () => getState().config.top,
  save: (to) => saveConfig({ top: { ...getState().config.top, ...to } }),
};

/** How a bar says something, with a way to take back what it is about. */
export type Say = (text: string, undo?: () => void) => void;
