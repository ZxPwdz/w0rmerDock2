// Where a folder's panel and the icons in it go. Pure functions, like src/dock/layout.ts.
import type { Rect } from '../dock/layout';
import type { Edge } from '../model/config';

export interface PanelLayout {
  rect: Rect;
  columns: number;
  cell: { width: number; height: number };
  /** Top left corner of the first cell in the window. */
  grid: { x: number; y: number };
  /** Height of the visible part of the grid; more rows than fit can be scrolled. */
  visible: number;
  scrolls: boolean;
}

export const HEADER = 44;
const PAD = 16;
const DISTANCE = 14;
const MARGIN = 12;

interface Surroundings { bar: Rect; anchor: number; size: number; edge: Edge; room: { width: number; height: number } }

/**
 * "count" is how many apps the folder holds and sets the width; "cells" also counts one that may be dropped in.
 * Keeping them apart stops all the icons from being dealt out again just because something is being dragged. Up to
 * three stay in one row, which only gets wider.
 */
export function layoutPanel(count: number, cells: number, { bar, anchor, size, edge, room }: Surroundings): PanelLayout {
  const cell = { width: size + 44, height: size + 46 }; // room for names of two lines
  const widest = Math.max(3, Math.floor((room.width - 2 * (MARGIN + PAD)) / cell.width));
  const columns = Math.min(widest, 7, cells <= 3 ? Math.max(2, cells) : Math.max(3, Math.ceil(Math.sqrt(count * 1.5))));
  const rows = Math.max(1, Math.ceil(cells / columns));

  const space = edge === 'bottom' ? bar.y - DISTANCE - MARGIN : room.height - bar.y - bar.height - DISTANCE - MARGIN;
  const fitting = Math.max(1, Math.floor((space - HEADER - PAD) / cell.height));
  // Half a row peeking out shows there is more to scroll to.
  const visible = rows <= fitting ? rows * cell.height : (fitting - 0.5) * cell.height;

  const width = columns * cell.width + 2 * PAD, height = HEADER + visible + PAD;
  const x = Math.round(Math.max(MARGIN, Math.min(anchor - width / 2, room.width - width - MARGIN)));
  const y = Math.round(edge === 'bottom' ? bar.y - DISTANCE - height : bar.y + bar.height + DISTANCE);
  return { rect: { x, y, width, height }, columns, cell, grid: { x: x + PAD, y: y + HEADER }, visible, scrolls: rows > fitting };
}

export const cellPosition = (p: PanelLayout, index: number) =>
  ({ x: (index % p.columns) * p.cell.width, y: Math.floor(index / p.columns) * p.cell.height });

/** The slot under the mouse, at most the one after the last of "count" icons. */
export function cellAt(p: PanelLayout, mouse: { x: number; y: number }, scrolled: number, count: number): number {
  const column = Math.max(0, Math.min(p.columns - 1, Math.floor((mouse.x - p.grid.x) / p.cell.width)));
  const row = Math.max(0, Math.floor((mouse.y - p.grid.y + scrolled) / p.cell.height));
  return Math.min(row * p.columns + column, count);
}
