import type { Events } from '../bridge/host';
import { cellAt } from '../folders/panelLayout';
import { folderOf, insertItems, mergeItems, moveItem, type Item, type Place } from '../model/config';
import { getState, saveItems, wornBy } from '../model/store';
import { remove } from './actions';
import type { BarEngine } from './engine';
import { contains, expand, goesIntoFolders, measure, type Geometry, type Point } from './geometry';
import { guestsOf } from './guests';
import { targetOnBar } from './layout';
import { currentRoom } from './room';
import { showToast, ui, type Over, type Ui } from './ui';

const START = 6; // pixels before a press counts as a drag
const MERGE_AFTER = 280; // milliseconds over the middle of an icon before a drop makes a folder
const OPEN_AFTER = 650; // and over a folder before it opens

const now = (): Geometry => measure(getState().config, wornBy(getState()), ui.get(), currentRoom(), guestsOf(getState()));

/** Moves icons with the mouse, and makes room for files coming in from other programs. */
export class DragControl {
  private press: { item: Item; start: Point; grip: Point; stays: boolean } | null = null;
  private timers: number[] = [];
  private opened: string | null = null; // a folder that opened because something hovered over it

  constructor(private readonly engine: BarEngine, private readonly onClick: (item: Item, e: PointerEvent) => void) {}

  /** The button went down on an icon. What follows is a click or, unless it "stays" where it is, a drag. */
  down(item: Item, at: Point, centre: Point, stays = false) {
    this.press = { item, start: at, grip: { x: centre.x - at.x, y: centre.y - at.y }, stays };
    addEventListener('pointermove', this.onMove);
    addEventListener('pointerup', this.onUp);
    addEventListener('pointercancel', this.cancel);
  }

  private readonly onMove = (e: PointerEvent) => {
    const { item, start, grip, stays } = this.press!, at = { x: e.clientX, y: e.clientY };
    if (!ui.get().drag) {
      if (Math.hypot(at.x - start.x, at.y - start.y) < START) return;
      if (stays) return this.forget();
      this.begin(item);
    }
    this.engine.hold(item.id, { x: at.x + grip.x, y: at.y + grip.y });
    this.aim(item, at);
  };

  private readonly onUp = (e: PointerEvent) => {
    const { item, grip } = this.press!, over = ui.get().drag?.over;
    this.forget();
    if (over) this.finish(item, over, { x: e.clientX + grip.x, y: e.clientY + grip.y });
    else this.onClick(item, e);
  };

  /** Esc: everything goes back to where it was. */
  readonly cancel = () => {
    if (!this.press) return;
    this.forget();
    if (!ui.get().drag) return;
    this.engine.letGo();
    ui.set({ drag: null, ...this.closeOpened() });
  };

  private forget() {
    this.press = null;
    this.calm();
    removeEventListener('pointermove', this.onMove);
    removeEventListener('pointerup', this.onUp);
    removeEventListener('pointercancel', this.cancel);
  }

  private calm() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }

  private closeOpened(): Partial<Ui> {
    const close = this.opened !== null && ui.get().folder === this.opened;
    this.opened = null;
    return close ? { folder: null } : {};
  }

  private begin(item: Item) {
    const { cells, slots } = now(), cell = cells.findIndex((c) => c?.id === item.id);
    const over: Over = cell >= 0 ? { kind: 'panel', gap: cell } : { kind: 'bar', gap: slots.findIndex((s) => s?.id === item.id) };
    const { folder, live } = ui.get();
    this.engine.point(null, null); // the mouse now points at places, not at icons
    ui.set({
      drag: { item, over }, folder: folder === item.id || live ? null : folder,
      hovered: null, naming: false, menu: null, popover: null, toast: null, landed: null,
    });
  }

  // ---- where it would land ------------------------------------------------------------------------------------------

  private aim(item: Item | null, at: Point) {
    const before = ui.get().drag?.over, over = this.find(item, at, before);
    if (JSON.stringify(over) === JSON.stringify(before)) return;
    const sameTarget = over.kind === 'onto' && before?.kind === 'onto' && over.id === before.id;
    ui.set({ drag: { item, over } });
    if (sameTarget) return;
    this.calm();
    if (over.kind === 'onto') this.linger(item, over.id);
  }

  private find(item: Item | null, at: Point, before: Over | undefined): Over {
    const { bar, slots, folder, panel, cells } = now();
    if (panel && !folder!.live && goesIntoFolders(item) && contains(expand(panel.rect, 8), at)) {
      const scrolled = document.querySelector('.panel-grid')?.scrollTop ?? 0;
      return { kind: 'panel', gap: cellAt(panel, at, scrolled, cells.filter(Boolean).length) };
    }

    const gap = before?.kind === 'bar' || before?.kind === 'onto' ? before.gap : null;
    let target = targetOnBar(bar, gap, at);
    if (target.kind === 'onto') {
      const icon = slots.filter((s) => s !== null)[target.index];
      // Apps go into folders or make one together. Folders and widgets go into nothing, files only into folders, and
      // nothing goes into a Windows folder: that would have to move the program itself.
      if (icon.kind === 'folder' ? goesIntoFolders(item) : icon.kind === 'app' && !icon.live && item?.kind === 'app') {
        const ready = icon.kind === 'folder' || (before?.kind === 'onto' && before.id === icon.id && before.ready);
        return { kind: 'onto', id: icon.id, gap, ready };
      }
      target = targetOnBar(bar, gap, at, false);
    }
    return target.kind === 'gap' ? { kind: 'bar', gap: target.index } : { kind: 'away' };
  }

  /** Staying on an icon for a moment arms it; staying on a folder opens it. */
  private linger(item: Item | null, id: string) {
    const isFolder = getState().config.items.find((i) => i.id === id)?.kind === 'folder';
    this.timers.push(window.setTimeout(() => {
      const over = ui.get().drag?.over;
      if (over?.kind !== 'onto') return;
      if (!isFolder) ui.set({ drag: { item, over: { ...over, ready: true } } });
      else if (ui.get().folder !== id) { this.opened = id; ui.set({ folder: id }); }
    }, isFolder ? OPEN_AFTER : MERGE_AFTER));
  }

  /** The spot on the bar for something let go over an icon without wanting a folder. */
  private beside(over: Over & { kind: 'onto' }): Place {
    if (over.gap !== null) return { index: over.gap };
    return { index: now().slots.filter(Boolean).findIndex((s) => s!.id === over.id) + 1 };
  }

  // ---- letting go ---------------------------------------------------------------------------------------------------

  private finish(item: Item, over: Over, at: Point) {
    const items = getState().config.items, folder = ui.get().folder!;
    const done: Partial<Ui> = { drag: null };
    const from = this.engine.rectOf(item.id);
    this.engine.letGo();

    if (over.kind === 'away') {
      ui.set({ ...done, ...this.closeOpened() });
      remove(item.id, from);
      return;
    }

    if (over.kind === 'panel') {
      this.opened = null; // stays open, to show where it went
      ui.set({ ...done, landed: { id: item.id, ...at } });
      saveItems(moveItem(items, item.id, { folder, index: over.gap }));
      return;
    }

    if (over.kind === 'onto' && over.ready) {
      const next = mergeItems(items, item.id, over.id), home = folderOf(next, item.id);
      const target = this.engine.rectOf(over.id);
      if (from && target) done.leaving = { item, from, to: { x: target.x + target.width / 2, y: target.y + target.height / 2 } };
      const isNew = home && !items.some((i) => i.id === home.id);
      ui.set({ ...done, ...(isNew ? { folder: home.id, naming: true } : this.closeOpened()) });
      saveItems(next);
      return;
    }

    ui.set({ ...done, ...this.closeOpened() });
    saveItems(moveItem(items, item.id, over.kind === 'onto' ? this.beside(over) : { index: over.gap }));
  }

  // ---- from other programs ------------------------------------------------------------------------------------------

  outside({ phase, x, y }: Events['drag']) {
    if (phase === 'leave') {
      this.calm();
      ui.set({ drag: null, ...this.closeOpened() });
    } else if (phase !== 'drop') {
      this.aim(null, { x, y });
    }
    // After a drop the gap stays open until the program has looked at the files.
  }

  dropped(added: Item[]) {
    const { drag, folder } = ui.get(), over = drag?.over, items = getState().config.items;
    this.calm();
    ui.set({ drag: null, ...(over?.kind === 'panel' ? {} : this.closeOpened()) });
    this.opened = null;
    if (!added.length) return showToast("That can't be added to the dock.");

    const place: Place =
      over?.kind === 'panel' ? { folder: folder!, index: over.gap }
      : over?.kind === 'onto' ? { folder: over.id, index: Number.MAX_SAFE_INTEGER }
      : { index: over?.kind === 'bar' ? over.gap : items.length };
    saveItems(insertItems(items, added, place));
  }
}
