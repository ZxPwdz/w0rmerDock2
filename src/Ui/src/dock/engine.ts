import type { Edge, HoverMode, Item } from '../model/config';
import type { Point } from './geometry';
import { pull, slotX, spring, wave, widthOf, type BarLayout, type Rect, type Spring } from './layout';

interface Tile {
  x: Spring; y: Spring; pop: Spring;
  /** Turned towards the mouse, in degrees. */
  turn: Spring; nod: Spring;
  /** Squeezed flat (above 0) or tall (below 0). */
  squash: Spring;
  /** How wide it is, compared to an icon. Whatever is narrower is part of the bar: it goes along, but never pops up. What is wider is as much taller. */
  share: number;
  slot: number; written: string;
}

const newTile = (x: number, y: number, pop: number, slot: number, share = 1): Tile =>
  ({ x: spring(x), y: spring(y), pop: spring(pop), turn: spring(0), nod: spring(0), squash: spring(0), share, slot, written: '' });

interface Setup { layout: BarLayout; hover: HoverMode; scale: number; edge: Edge }

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const LABEL_DISTANCE = 10, BUBBLE_DISTANCE = 14;
/** The most an icon turns towards the mouse, in degrees. */
const TURN = 24;
/** How high an icon lifts off, as a share of what it would grow by. */
export const LIFT = 1.15;

/**
 * Moves everything on the bar. React decides what exists; this decides where it is, straight on the elements and only
 * while something is actually moving. When all has settled it stops, and the dock costs nothing.
 */
export class BarEngine {
  private readonly tiles = new Map<string, Tile>();
  private readonly elements = new Map<string, HTMLElement>();
  private setup: Setup | null = null;
  private left = spring(0);
  private right = spring(0);
  private swell = spring(0); // how far the wave has risen, 0 to 1
  private mouse: Point = { x: 0, y: 0 };
  private hovered: string | null = null;
  private held: { id: string; at: Point } | null = null;
  private label: { element: HTMLElement; width: number } | null = null;
  private waiting = new Set<() => void>();
  private frame = 0;
  private last = 0;

  /** Told at every step where the bar is, and the middle of the icon under the mouse. */
  constructor(private readonly onBar: (bar: Rect, hovered: number | null) => void) {}

  /** What goes in which slot. Null is a slot left open for something being dragged. */
  arrange(items: (Item | null)[], setup: Setup) {
    const first = !this.setup;
    this.setup = setup;
    const { layout } = setup, { held } = this;
    for (const id of this.tiles.keys()) if (id !== held?.id && !items.some((i) => i?.id === id)) this.tiles.delete(id);
    items.forEach((item, slot) => {
      if (!item) return;
      const tile = this.tiles.get(item.id), share = layout.places[slot].width / layout.size;
      if (tile) Object.assign(tile, { slot, share });
      else this.tiles.set(item.id, newTile(slotX(layout, slot), 0, first ? 1 : 0.4, slot, share));
    });
    if (first) {
      this.left.at = layout.bar.x;
      this.right.at = layout.bar.x + layout.bar.width;
    }
    this.draw(); // now, so that nothing new is ever seen in the wrong place
    this.wake();
  }

  attach(id: string, element: HTMLElement | null) {
    if (!element) { this.elements.delete(id); return; }
    this.elements.set(id, element);
    const tile = this.tiles.get(id);
    if (tile) tile.written = '';
  }

  /** The name shown at the icon under the mouse. Call again when its text changes. */
  attachLabel(element: HTMLElement | null) {
    this.label = element && { element, width: element.offsetWidth };
    this.drawLabel();
  }

  point(at: Point | null, hovered: string | null) {
    if (!at && !this.hovered) return;
    if (at) this.mouse = at;
    const tile = hovered && hovered !== this.hovered ? this.tiles.get(hovered) : null;
    if (tile && tile.share >= 1 && this.setup?.hover === 'jelly' && !calm.matches) tile.squash.speed = -7 * Math.sqrt(this.setup.scale - 1);
    this.hovered = hovered;
    this.wake();
  }

  /** An icon follows the mouse until letGo; then it springs to its slot. */
  hold(id: string, at: Point) {
    if (!this.setup) return;
    this.held = { id, at };
    const y = at.y - this.setup.layout.middle, tile = this.tiles.get(id);
    if (tile) Object.assign(tile, { x: spring(at.x), y: spring(y) });
    else this.tiles.set(id, newTile(at.x, y, 1, 0));
    this.wake();
  }

  letGo() {
    this.held = null;
    this.wake();
  }

  /** A little hop, to show that a click was received. */
  hop(id: string) {
    const tile = this.tiles.get(id);
    if (!tile || calm.matches) return;
    tile.y.speed = this.setup!.edge === 'bottom' ? -900 : 900;
    this.wake();
  }

  /** Where an icon is right now, magnification included. */
  rectOf(id: string): Rect | null {
    const tile = this.tiles.get(id);
    if (!tile || !this.setup) return null;
    const { x, y, scale } = this.place(id, tile), { size } = this.setup.layout, width = widthOf(tile.share, size) * scale, height = size * scale;
    return { x: x - width / 2, y: y - height / 2, width, height };
  }

  /** Runs once everything has come to rest, at once if it already has. Returns a function that calls it off. */
  whenStill(run: () => void): () => void {
    if (!this.frame) { run(); return () => {}; }
    this.waiting.add(run);
    return () => void this.waiting.delete(run);
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.frame = -1; // nothing may start it again
  }

  // ---- every frame --------------------------------------------------------------------------------------------------

  private wake() {
    if (this.frame || !this.setup) return;
    this.last = 0;
    this.frame = requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number) => {
    const seconds = this.last ? Math.min(0.05, (now - this.last) / 1000) : 1 / 120;
    this.last = now;
    const { layout, hover, scale, edge } = this.setup!, { bar } = layout, half = layout.size / 2;
    const move = (s: Spring, goal: number, stiffness: number, bounce: number, close?: number) =>
      pull(s, goal, calm.matches ? 10 : seconds, stiffness, bounce, close); // ten seconds in one go: straight to the end

    let moving = move(this.left, bar.x, 20, 0.15);
    moving = move(this.right, bar.x + bar.width, 20, 0.15) || moving;
    moving = move(this.swell, hover === 'wave' && this.hovered ? 1 : 0, 17, 0, 0.004) || moving;
    for (const [id, tile] of this.tiles) {
      const held = id === this.held?.id, hovered = !held && id === this.hovered && tile.share >= 1;
      const lifted = hovered && hover === 'lift' ? (edge === 'bottom' ? -LIFT : LIFT) * (scale - 1) * layout.size : 0;
      if (!held) {
        moving = move(tile.x, slotX(layout, tile.slot), 20, 0.15) || moving;
        moving = move(tile.y, lifted, 20, lifted ? 0.4 : 0.15) || moving;
      }
      const grown = hover === 'pop' || hover === 'tilt' || hover === 'jelly' ? scale : hover === 'lift' ? 1 + (scale - 1) * 0.25 : 1;
      moving = move(tile.pop, held ? 1.12 : hovered ? grown : 1, 26, 0.32, 0.002) || moving;

      const turned = hovered && hover === 'tilt', towards = (off: number) => (turned ? Math.max(-1, Math.min(1, off / half)) * TURN : 0);
      moving = move(tile.turn, towards(this.mouse.x - tile.x.at), 18, 0.2, 0.1) || moving;
      moving = move(tile.nod, towards(layout.middle - this.mouse.y), 18, 0.2, 0.1) || moving;
      moving = move(tile.squash, 0, 21, 0.8, 0.002) || moving;
    }

    this.draw();
    this.frame = moving ? requestAnimationFrame(this.tick) : 0;
    if (moving) return;
    const waiting = [...this.waiting];
    this.waiting.clear();
    waiting.forEach((run) => run());
  };

  private extra() {
    const s = this.setup!;
    return s.hover === 'wave' ? (s.scale - 1) * this.swell.at : 0;
  }

  private place(id: string, tile: Tile) {
    const { layout, hover, edge } = this.setup!;
    if (hover !== 'wave' || id === this.held?.id) return { x: tile.x.at, y: layout.middle + tile.y.at, scale: tile.pop.at };
    const w = wave(layout, this.mouse.x, this.extra()), scale = (tile.share >= 1 ? w.scale(tile.x.at) : 1) * tile.pop.at;
    // Grow away from the edge of the screen, out of the bar.
    const lift = ((scale - 1) * layout.size) / 2;
    return { x: w.move(tile.x.at), y: layout.middle + tile.y.at + (edge === 'bottom' ? -lift : lift), scale };
  }

  private draw() {
    const { layout } = this.setup!, extra = this.extra(), w = extra ? wave(layout, this.mouse.x, extra) : null;
    const from = w ? w.move(this.left.at) : this.left.at, to = w ? w.move(this.right.at) : this.right.at;
    const lit = this.hovered && !this.held ? this.tiles.get(this.hovered) : null;
    this.onBar({ x: from, y: layout.bar.y, width: to - from, height: layout.bar.height }, lit ? this.place(this.hovered!, lit).x : null);
    for (const [id, tile] of this.tiles) this.drawTile(id, tile);
    this.drawLabel();
  }

  private drawTile(id: string, tile: Tile) {
    const element = this.elements.get(id);
    if (!element) return;
    const { x, y, scale } = this.place(id, tile), { size } = this.setup!.layout, half = size / 2, side = widthOf(tile.share, size) / 2;
    // At rest, land on whole pixels, or every icon would be slightly soft.
    const still = scale === 1 && !tile.x.speed && !tile.y.speed;
    const left = still ? Math.round(x - side) : x - side, top = still ? Math.round(y - half) : y - half;
    const { turn, nod, squash } = tile, wide = scale * (1 + squash.at), tall = scale * (1 - squash.at);
    const transform = `translate(${left.toFixed(2)}px, ${top.toFixed(2)}px) scale(${wide.toFixed(4)}, ${tall.toFixed(4)})`
      + (turn.at || nod.at ? ` perspective(${(half * 9).toFixed()}px) rotateX(${nod.at.toFixed(2)}deg) rotateY(${turn.at.toFixed(2)}deg)` : '');
    if (transform === tile.written) return;
    tile.written = transform;
    element.style.transform = transform;
  }

  private drawLabel() {
    const id = this.held?.id ?? this.hovered, tile = id && this.tiles.get(id);
    if (!this.label || !tile || !this.setup) return;
    const { layout, edge } = this.setup, { x, y, scale } = this.place(id, tile), half = (layout.size * Math.max(1, tile.share) * scale) / 2;
    const { element, width } = this.label;
    const left = Math.max(6, Math.min(x - width / 2, innerWidth - width - 6)), away = element.dataset.bubble ? BUBBLE_DISTANCE : LABEL_DISTANCE;
    const top = edge === 'bottom' ? `calc(${(y - half - away).toFixed(1)}px - 100%)` : `${(y + half + away).toFixed(1)}px`;
    element.style.transform = `translate(${left.toFixed(1)}px, ${top})`;
    if (element.dataset.bubble) element.style.setProperty('--tail', `${Math.max(16, Math.min(x - left, width - 16)).toFixed(1)}px`); // where it points
  }
}
