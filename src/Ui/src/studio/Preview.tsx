// A look as it will be on the desktop: a piece of your wallpaper, the bar, and your own icons on it.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { DESIGN_SIZE, gaugeStyle, layoutBar, scaleOf, shareOf, slotAt, slotX, widthOf, type BarLayout, type Rect } from '../dock/layout';
import type { Item } from '../model/config';
import { getState, useStore, useWorn } from '../model/store';
import { ItemIcon } from '../plate/FolderIcon';
import { Light } from '../plate/Light';
import { dividerStyle, edgeAt, themeStyle } from '../plate/Plate';
import { Front } from '../surface/Front';
import { SurfaceRenderer } from '../surface/renderer';
import { Surface, type SurfaceHandle } from '../surface/Surface';
import { isAnimated, reach, type Theme } from '../theme/theme';

const DOCK_ROOM = { width: 1920, height: 680 };

/** Shown between icons if the dock has none of its own. */
const divider: Item = { id: 'divider', kind: 'divider', name: '' };
const isDivider = (item?: Item) => item?.kind === 'divider';

/** Icons worth showing: the ones that work, with a folder among them if there is one, and what stands between them. */
function usePreviewItems(count: number, dividers: boolean): Item[] {
  const items = useStore((s) => s.config.items), missing = useStore((s) => s.missing);
  return useMemo(() => {
    const good = items.filter((i) => i.kind === 'folder' || (dividers && isDivider(i)) || (i.icon && !missing.includes(i.id)));
    const shown = good.filter((item, i) => !isDivider(item) || (i > 0 && !isDivider(good[i - 1]))).slice(0, count);
    if (isDivider(shown.at(-1))) shown.pop();
    const folder = good.find((i) => i.kind === 'folder');
    if (folder && !shown.includes(folder)) shown.splice(-1, 1, folder);
    if (dividers && shown.length > 2 && !shown.some(isDivider)) {
      if (shown.length === count) shown.pop();
      shown.splice(shown.length >> 1, 0, divider);
    }
    return shown;
  }, [items, missing, count, dividers]);
}

/** Where the bar goes in the middle of a preview, and how many icons fit on it. */
function usePreview(theme: Theme, width: number, height: number, { plateSize, gap }: { plateSize: number; gap: number }, most = 99) {
  const k = scaleOf(plateSize), margin = Math.max(18, reach(theme, k).side + 4);
  const fitting = Math.floor((width - 2 * margin - (theme.logoRoom + 2 * theme.padX - gap) * k) / (plateSize + gap * k));
  const items = usePreviewItems(Math.max(theme.logoRoom ? 4 : 1, Math.min(most, fitting)), most > 9); // beside a wide logo, a few smaller ones
  const layout = layoutBar(items.map((item) => shareOf(item, theme)), { plateSize, gap, edge: 'top', edgeMargin: 0 }, theme, { width, height, side: margin / k });
  const bar: Rect = { ...layout.bar, y: Math.round((height - layout.bar.height) / 2) };
  return { items, layout, bar };
}

/** The icons, and what a look puts in front of its bar. */
function Icons({ theme, items, layout, bar, lit }: { theme: Theme; items: Item[]; layout: BarLayout; bar: Rect; lit?: boolean }) {
  const half = layout.size / 2, middle = bar.y + bar.height / 2;
  return (
    <>
      <div className="front" style={{ transform: `translate(${bar.x}px, ${bar.y}px)` }}><Front theme={theme} size={layout.size} height={bar.height} /></div>
      {items.map((item, i) => {
        const x = slotX(layout, i), place = (x - bar.x) / bar.width, edge = edgeAt(theme, place), width = widthOf(shareOf(item, theme), layout.size);
        if (isDivider(item)) return (
          <div key={item.id} className="stage-icon" data-divider
            style={{ left: x - width / 2, top: middle - half, width, height: layout.size, '--k': scaleOf(layout.size), ...dividerStyle(theme, place) } as CSSProperties}>
            <ItemIcon theme={theme} item={item} />
          </div>
        );
        return (
          <div key={item.id} className="stage-icon" title={lit ? item.name : undefined} data-gauge={gaugeStyle(theme, item)}
            style={{ left: x - half, top: middle - half, width: layout.size, height: layout.size, ...(edge && { '--edge': edge }) } as CSSProperties}>
            {lit && <Light kind={theme.hoverLight} />}
            <ItemIcon theme={theme} item={item} />
          </div>
        );
      })}
    </>
  );
}

/** The part of the wallpaper that lies behind the real dock, so that glass looks here the way it will there. */
function wallpaperBehind(width: number, height: number) {
  const { edge, edgeMargin, plateSize } = getState().config, { wallpaper } = getState();
  const picture = wallpaper ?? DOCK_ROOM;
  const middle = edge === 'top' ? edgeMargin + plateSize : picture.height - edgeMargin - plateSize;
  return {
    x: Math.round(Math.max(0, picture.width - width) / 2),
    y: Math.round(Math.max(0, Math.min(picture.height - height, middle - height / 2))),
  };
}

const wallStyle = (at: { x: number; y: number }, wallpaper: { width: number; height: number; image: HTMLImageElement } | null) =>
  wallpaper ? { backgroundImage: `url("${wallpaper.image.src}")`, backgroundSize: `${wallpaper.width}px ${wallpaper.height}px`, backgroundPosition: `${-at.x}px ${-at.y}px` } : {};

export function Stage({ theme: look }: { theme: Theme }) {
  const theme = useWorn(look);
  const element = useRef<HTMLDivElement>(null), surface = useRef<SurfaceHandle>(null);
  const [{ width, height }, setSize] = useState({ width: 760, height: 212 });
  useLayoutEffect(() => {
    // In a low window the settings need the room more.
    const watch = new ResizeObserver(() => setSize({ width: element.current!.clientWidth, height: Math.round(Math.max(160, Math.min(212, innerHeight * 0.28))) }));
    watch.observe(element.current!);
    watch.observe(document.documentElement);
    return () => watch.disconnect();
  }, []);

  const wallpaper = useStore((s) => s.wallpaper), hoverScale = useStore((s) => s.config.hoverScale), still = useStore((s) => s.config.animations === 0);
  const plateSize = useStore((s) => s.config.plateSize), gap = useStore((s) => s.config.gap);
  const { items, layout, bar } = usePreview(theme, width, height, { plateSize, gap });
  const wallAt = wallpaperBehind(width, height);

  const point = (e: React.PointerEvent | null) => {
    const r = element.current!.getBoundingClientRect(), x = (e?.clientX ?? -1) - r.left, y = (e?.clientY ?? -1) - r.top;
    const over = x > bar.x && x < bar.x + bar.width && y > bar.y && y < bar.y + bar.height, slot = over ? slotAt(layout, x) : -1;
    surface.current?.point(over ? { x, y } : null);
    surface.current?.guide(slot >= 0 ? slotX(layout, slot) : null);
  };

  const hover: Record<string, number> = { '--hover': hoverScale };
  return (
    <div ref={element} className="stage" style={{ ...themeStyle(theme), ...wallStyle(wallAt, wallpaper), ...hover, height }} data-calm={still || undefined}
      onPointerMove={point} onPointerLeave={() => point(null)} onClick={(e) => surface.current?.send(e.clientX - element.current!.getBoundingClientRect().left)}>
      <Surface key={theme.skin ? 'skin' : 'live'} theme={theme} body={bar} size={layout.size} handle={surface} wallAt={wallAt} />
      <Icons theme={theme} items={items} layout={layout} bar={bar} lit />
    </div>
  );
}

// ---- thumbnails -----------------------------------------------------------------------------------------------------

const SCALE = 0.5, THUMB = { width: 236, height: 70 };
const scene = { width: THUMB.width / SCALE, height: THUMB.height / SCALE };
const normal = { plateSize: DESIGN_SIZE, gap: 10 }; // whatever the size of the dock is

// A browser only allows a handful of live graphics canvases, so all thumbnails are drawn by one and copied.
let painter: { canvas: OffscreenCanvas; renderer: SurfaceRenderer } | null = null;

/** False while the graphics card is still preparing this look. */
function paint(target: HTMLCanvasElement, theme: Theme, body: Rect, time: number, origin: { x: number; y: number }): boolean {
  if (!painter) {
    const canvas = new OffscreenCanvas(1, 1);
    painter = { canvas, renderer: new SurfaceRenderer(canvas) };
  }
  if (!painter.renderer.draw(scene.width, scene.height, devicePixelRatio * SCALE, {
    theme, scale: 1, body, time, mouse: { x: 0, y: 0, near: 0 }, wallpaper: getState().wallpaper, origin,
  })) return false;
  Object.assign(target, { width: painter.canvas.width, height: painter.canvas.height });
  target.getContext('2d')!.drawImage(painter.canvas, 0, 0);
  return true;
}

/** The first time, preparing a look keeps the graphics card busy for a moment. So they take turns, from the top of the list. */
let queue = Promise.resolve();
const takeTurns = (done: () => boolean) => {
  queue = queue.then(async () => { while (!done()) await new Promise((r) => setTimeout(r, 25)); });
};

/** Looks that have been drawn before. */
const known = new Set<string>();

/** A small picture of a look. It comes to life while "moving" is set. */
export function Thumbnail({ theme, moving }: { theme: Theme; moving: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null), time = useRef(2.4);
  const wallpaper = useStore((s) => s.wallpaper);
  const { items, layout, bar } = usePreview(theme, scene.width, scene.height, normal, 6);
  const wallAt = wallpaperBehind(scene.width, scene.height);

  useEffect(() => {
    if (theme.skin) return;
    let gone = false, last = performance.now(), frame = 0;
    const draw = () => gone || paint(canvas.current!, theme, bar, time.current, wallAt);
    if (!known.has(theme.id)) takeTurns(() => { const done = draw(); if (done) known.add(theme.id); return done; });
    else if (!draw()) takeTurns(draw);
    if (moving && isAnimated(theme)) frame = requestAnimationFrame(function next(now) {
      time.current += ((now - last) / 1000) * theme.speed;
      last = now;
      draw();
      frame = requestAnimationFrame(next);
    });
    return () => { gone = true; cancelAnimationFrame(frame); };
  }, [theme, moving, wallpaper, bar.x, bar.y, bar.width, bar.height]);

  return (
    <div className="thumb" style={THUMB}>
      <div className="thumb-scene" style={{ ...themeStyle(theme), ...wallStyle(wallAt, wallpaper), ...scene, transform: `scale(${SCALE})` }}>
        {theme.skin ? <Surface theme={theme} body={bar} size={layout.size} /> : <canvas ref={canvas} style={scene} />}
        <Icons theme={theme} items={items} layout={layout} bar={bar} />
      </div>
    </div>
  );
}
