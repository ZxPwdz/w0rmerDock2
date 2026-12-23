// A look as it will be on the desktop: a piece of your wallpaper, the bar, and your own icons on it.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { layoutBar, slotX, type Rect } from '../dock/layout';
import type { Item } from '../model/config';
import { getState, useStore } from '../model/store';
import { ItemIcon } from '../plate/FolderIcon';
import { themeStyle } from '../plate/Plate';
import { SurfaceRenderer } from '../surface/renderer';
import { Surface, type SurfaceHandle } from '../surface/Surface';
import { isAnimated, reach, type Theme } from '../theme/theme';

const DOCK_ROOM = { width: 1920, height: 680 };

/** Icons worth showing: the ones that work, with a folder among them if there is one. */
function usePreviewItems(count: number): Item[] {
  const items = useStore((s) => s.config.items), missing = useStore((s) => s.missing);
  return useMemo(() => {
    const good = items.filter((i) => i.kind === 'folder' || (i.icon && !missing.includes(i.id)));
    const shown = good.slice(0, count), folder = good.find((i) => i.kind === 'folder');
    if (folder && !shown.includes(folder)) shown.splice(-1, 1, folder);
    return shown;
  }, [items, missing, count]);
}

/** Where the bar goes in the middle of a preview, and how many icons fit on it. */
function usePreview(theme: Theme, width: number, height: number, most = 99) {
  const plateSize = useStore((s) => s.config.plateSize), gap = useStore((s) => s.config.gap);
  const margin = Math.max(18, reach(theme).side + 4);
  const fitting = Math.floor((width - 2 * margin - 2 * theme.padX * (plateSize / 52) + gap) / (plateSize + gap));
  const items = usePreviewItems(Math.max(1, Math.min(most, fitting)));
  const layout = layoutBar(items.length, { plateSize, gap, edge: 'top', edgeMargin: 0 }, theme, { width, height, side: margin });
  const bar: Rect = { ...layout.bar, y: Math.round((height - layout.bar.height) / 2) };
  return { items, layout, bar, middle: bar.y + bar.height / 2 };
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

export function Stage({ theme }: { theme: Theme }) {
  const element = useRef<HTMLDivElement>(null), surface = useRef<SurfaceHandle>(null);
  const [{ width, height }, setSize] = useState({ width: 760, height: 212 });
  useLayoutEffect(() => {
    // In a low window the settings need the room more.
    const watch = new ResizeObserver(() => setSize({ width: element.current!.clientWidth, height: Math.round(Math.max(160, Math.min(212, innerHeight * 0.28))) }));
    watch.observe(element.current!);
    watch.observe(document.documentElement);
    return () => watch.disconnect();
  }, []);

  const wallpaper = useStore((s) => s.wallpaper), hoverScale = useStore((s) => s.config.hoverScale);
  const { items, layout, bar, middle } = usePreview(theme, width, height);
  const wallAt = wallpaperBehind(width, height);

  const point = (e: React.PointerEvent | null) => {
    if (!e) return surface.current?.point(null);
    const r = element.current!.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    surface.current?.point(x > bar.x && x < bar.x + bar.width && y > bar.y && y < bar.y + bar.height ? { x, y } : null);
  };

  const hover: Record<string, number> = { '--hover': hoverScale };
  return (
    <div ref={element} className="stage" style={{ ...themeStyle(theme), ...wallStyle(wallAt, wallpaper), ...hover, height }}
      onPointerMove={point} onPointerLeave={() => point(null)}>
      <Surface key={theme.skin ? 'skin' : 'live'} theme={theme} body={bar} size={layout.size} handle={surface} wallAt={wallAt} />
      {theme.tag && !theme.skin && <div className="tag" style={{ transform: `translate(${bar.x + 30}px, ${bar.y}px) translateY(-50%)` }}>{theme.tag}</div>}
      {items.map((item, i) => (
        <div key={item.id} className="stage-icon" title={item.name}
          style={{ left: slotX(layout, i) - layout.size / 2, top: middle - layout.size / 2, width: layout.size, height: layout.size }}>
          <ItemIcon theme={theme} item={item} />
        </div>
      ))}
    </div>
  );
}

// ---- thumbnails -----------------------------------------------------------------------------------------------------

const SCALE = 0.5, THUMB = { width: 236, height: 70 };
const scene = { width: THUMB.width / SCALE, height: THUMB.height / SCALE };

// A browser only allows a handful of live graphics canvases, so all thumbnails are drawn by one and copied.
let painter: { canvas: OffscreenCanvas; renderer: SurfaceRenderer } | null = null;

function paint(target: HTMLCanvasElement, theme: Theme, body: Rect, time: number, origin: { x: number; y: number }) {
  if (!painter) {
    const canvas = new OffscreenCanvas(1, 1);
    painter = { canvas, renderer: new SurfaceRenderer(canvas) };
  }
  painter.renderer.draw(scene.width, scene.height, devicePixelRatio * SCALE, {
    theme, body, time, mouse: { x: 0, y: 0, near: 0 }, wallpaper: getState().wallpaper, origin,
  });
  Object.assign(target, { width: painter.canvas.width, height: painter.canvas.height });
  target.getContext('2d')!.drawImage(painter.canvas, 0, 0);
}

/** A small picture of a look. It comes to life while "moving" is set. */
export function Thumbnail({ theme, moving }: { theme: Theme; moving: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null), time = useRef(2.4);
  const wallpaper = useStore((s) => s.wallpaper);
  const { items, layout, bar, middle } = usePreview(theme, scene.width, scene.height, 6);
  const wallAt = wallpaperBehind(scene.width, scene.height);

  useEffect(() => {
    if (theme.skin) return;
    const draw = () => paint(canvas.current!, theme, bar, time.current, wallAt);
    draw();
    if (!moving || !isAnimated(theme)) return;
    let last = performance.now(), frame = requestAnimationFrame(function next(now) {
      time.current += (now - last) / 1000;
      last = now;
      draw();
      frame = requestAnimationFrame(next);
    });
    return () => cancelAnimationFrame(frame);
  }, [theme, moving, wallpaper, bar.x, bar.y, bar.width, bar.height]);

  return (
    <div className="thumb" style={THUMB}>
      <div className="thumb-scene" style={{ ...themeStyle(theme), ...wallStyle(wallAt, wallpaper), ...scene, transform: `scale(${SCALE})` }}>
        {theme.skin ? <Surface theme={theme} body={bar} size={layout.size} /> : <canvas ref={canvas} style={scene} />}
        {items.map((item, i) => (
          <div key={item.id} className="stage-icon"
            style={{ left: slotX(layout, i) - layout.size / 2, top: middle - layout.size / 2, width: layout.size, height: layout.size }}>
            <ItemIcon theme={theme} item={item} />
          </div>
        ))}
      </div>
    </div>
  );
}
