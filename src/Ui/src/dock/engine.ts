import type { Edge, HoverMode } from '../model/config';
import type { Point } from './geometry';
import { pull, slotX, spring, wave, type BarLayout, type Rect, type Spring } from './layout';

interface Tile { x: Spring; y: Spring; pop: Spring; slot: number; written: string }

interface Setup { layout: BarLayout; hover: HoverMode; scale: number; edge: Edge }

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const LABEL_DISTANCE = 10;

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
  private mouse = 0;
  private hovered: string | null = null;
  private held: { id: string; at: Point } | null = null;
  private label: { element: HTMLElement; width: number } | null = null;
  private waiting = new Set<() => void>();
  private frame = 0;
  private last = 0;

  constructor(private readonly onBar: (bar: Rect) => void) {}

  /** Which icon goes in which slot. Null is a slot left open for something being dragged. */
  arrange(ids: (string | null)[], setup: Setup) {
    const first = !this.setup;
    this.setup = setup;
    const { layout } = setup, { held } = this;
    for (const id of this.tiles.keys()) if (id !== held?.id && !ids.includes(id)) this.tiles.delete(id);
    ids.forEach((id, slot) => {
      if (!id) return;
      const tile = this.tiles.get(id);
      if (tile) tile.slot = slot;
      else this.tiles.set(id, { x: spring(slotX(layout, slot)), y: spring(0), pop: spring(first ? 1 : 0.4), slot, written: '' });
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

  point(x: number | null, hovered: string | null) {
    if (x === null && !this.hovered) return;
    if (x !== null) this.mouse = x;
    this.hovered = hovered;
    this.wake();
  }

  /** An icon follows the mouse until letGo; then it springs to its slot. */
  hold(id: string, at: Point) {
    if (!this.setup) return;
    this.held = { id, at };
    const y = at.y - this.setup.layout.middle, tile = this.tiles.get(id);
    if (tile) Object.assign(tile, { x: spring(at.x), y: spring(y) });
    else this.tiles.set(id, { x: spring(at.x), y: spring(y), pop: spring(1), slot: 0, written: '' });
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
    const { x, y, scale } = this.place(id, tile), size = this.setup.layout.size * scale;
    return { x: x - size / 2, y: y - size / 2, width: size, height: size };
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
    const { layout, hover, scale } = this.setup!, { bar } = layout;
    const move = (s: Spring, goal: number, stiffness: number, bounce: number, close?: number) =>
      pull(s, goal, calm.matches ? 10 : seconds, stiffness, bounce, close); // ten seconds in one go: straight to the end

    let moving = move(this.left, bar.x, 20, 0.15);
    moving = move(this.right, bar.x + bar.width, 20, 0.15) || moving;
    moving = move(this.swell, hover === 'wave' && this.hovered ? 1 : 0, 17, 0, 0.004) || moving;
    for (const [id, tile] of this.tiles) {
      const held = id === this.held?.id;
      if (!held) {
        moving = move(tile.x, slotX(layout, tile.slot), 20, 0.15) || moving;
        moving = move(tile.y, 0, 20, 0.15) || moving;
      }
      const size = held ? 1.12 : hover === 'pop' && id === this.hovered ? scale : 1;
      moving = move(tile.pop, size, 26, 0.32, 0.002) || moving;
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
    const w = wave(layout, this.mouse, this.extra()), scale = w.scale(tile.x.at) * tile.pop.at;
    // Grow away from the edge of the screen, out of the bar.
    const lift = ((scale - 1) * layout.size) / 2;
    return { x: w.move(tile.x.at), y: layout.middle + tile.y.at + (edge === 'bottom' ? -lift : lift), scale };
  }

  private draw() {
    const { layout } = this.setup!, extra = this.extra(), w = extra ? wave(layout, this.mouse, extra) : null;
    const from = w ? w.move(this.left.at) : this.left.at, to = w ? w.move(this.right.at) : this.right.at;
    this.onBar({ x: from, y: layout.bar.y, width: to - from, height: layout.bar.height });
    for (const [id, tile] of this.tiles) this.drawTile(id, tile);
    this.drawLabel();
  }

  private drawTile(id: string, tile: Tile) {
    const element = this.elements.get(id);
    if (!element) return;
    const { x, y, scale } = this.place(id, tile), half = this.setup!.layout.size / 2;
    // At rest, land on whole pixels, or every icon would be slightly soft.
    const still = scale === 1 && !tile.x.speed && !tile.y.speed;
    const left = still ? Math.round(x - half) : x - half, top = still ? Math.round(y - half) : y - half;
    const transform = `translate(${left.toFixed(2)}px, ${top.toFixed(2)}px) scale(${scale.toFixed(4)})`;
    if (transform === tile.written) return;
    tile.written = transform;
    element.style.transform = transform;
  }

  private drawLabel() {
    const id = this.held?.id ?? this.hovered, tile = id && this.tiles.get(id);
    if (!this.label || !tile || !this.setup) return;
    const { layout, edge } = this.setup, { x, y, scale } = this.place(id, tile), half = (layout.size * scale) / 2;
    const { element, width } = this.label;
    const left = Math.max(6, Math.min(x - width / 2, innerWidth - width - 6));
    const top = edge === 'bottom' ? `calc(${(y - half - LABEL_DISTANCE).toFixed(1)}px - 100%)` : `${(y + half + LABEL_DISTANCE).toFixed(1)}px`;
    element.style.transform = `translate(${left.toFixed(1)}px, ${top})`;
  }
}
