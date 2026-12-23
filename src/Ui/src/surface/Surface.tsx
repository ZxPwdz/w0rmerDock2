import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type Ref } from 'react';
import type { Rect } from '../dock/layout';
import { SKIN_HEIGHT } from '../dock/layout';
import { useStore, wantWallpaper } from '../model/store';
import type { Theme } from '../theme/theme';
import { loadSkin, type Skin } from './skin';
import { SurfaceView } from './view';
import './surface.css';

export interface SurfaceHandle {
  /** Moves the body without going through React. */
  place(body: Rect): void;
  /** Mouse position in the window, or null. */
  point(at: { x: number; y: number } | null): void;
}

interface Props {
  theme: Theme;
  body: Rect;
  /** Icon size, which decides how large a skin's corners are drawn. */
  size: number;
  handle?: Ref<SurfaceHandle>;
  /** Whoever holds the handle decides where the body is, from left to right. "body" then only starts it off. */
  moves?: boolean;
  /** Which spot of the wallpaper lies at the top left, for glass. The dock's window starts where the picture does. */
  wallAt?: { x: number; y: number };
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** The themed shape behind the icons: drawn live, or made from a skin picture. */
export function Surface(props: Props) {
  return props.theme.skin ? <SkinSurface {...props} /> : <LiveSurface {...props} />;
}

const START = { x: 0, y: 0 };

function LiveSurface({ theme, body, moves, handle, wallAt = START }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<SurfaceView>(null);
  const current = useRef(body);
  const paused = useStore((s) => s.paused);
  const effects = useStore((s) => s.config.effects);
  const wallpaper = useStore((s) => s.wallpaper);
  const [failed, setFailed] = useState(false);

  const place = (to: Rect) => {
    current.current = to;
    view.current?.place(to, wallAt);
  };

  useImperativeHandle(handle, () => ({
    place,
    point: (at) => {
      const b = current.current;
      view.current?.point(at && { x: at.x - b.x - b.width / 2, y: at.y - b.y - b.height / 2 });
    },
  }));

  useLayoutEffect(() => {
    const v = (view.current = new SurfaceView(canvas.current!, moves));
    setFailed(!v.works);
    return () => { v.dispose(); view.current = null; };
  }, []);
  useLayoutEffect(() => { if (theme.material === 'glass') wantWallpaper(); }, [theme.material]);
  useLayoutEffect(() => view.current?.setWallpaper(wallpaper), [wallpaper]);
  useLayoutEffect(() => view.current?.setTheme(theme, effects && !calm.matches), [theme, effects]);
  useLayoutEffect(() => view.current?.setPaused(paused), [paused]);
  useLayoutEffect(() => {
    const { x, width } = moves ? current.current : body;
    place({ ...body, x, width });
  }, [body.x, body.y, body.width, body.height, wallAt.x, wallAt.y]);

  return (
    <>
      {failed && <div className="surface-plain" style={{ left: body.x, top: body.y, width: body.width, height: body.height }} />}
      <canvas ref={canvas} className="surface" />
    </>
  );
}

function SkinSurface({ theme, body, size, handle, moves }: Props) {
  const element = useRef<HTMLDivElement>(null);
  const [skin, setSkin] = useState<Skin | null>(null);
  const current = useRef(body);

  const place = (to: Rect) => {
    current.current = to;
    if (element.current) Object.assign(element.current.style, { left: `${to.x}px`, width: `${to.width}px` });
  };

  useEffect(() => {
    let wanted = true;
    void loadSkin(`themes/${theme.id}/${encodeURIComponent(theme.skin)}`).then((s) => { if (wanted) setSkin(s); }, () => setSkin(null));
    return () => { wanted = false; };
  }, [theme.id, theme.skin]);

  useImperativeHandle(handle, () => ({ place, point: () => {} }));
  useLayoutEffect(() => place(moves ? current.current : body), [skin, body.x, body.width]);

  const box: CSSProperties = { top: body.y, height: body.height };
  if (!skin) return <div ref={element} className="surface" style={box} />;
  const { top, right, bottom, left } = skin.slices;
  const scale = (SKIN_HEIGHT * size) / skin.height; // as tall as v1 drew it
  return (
    <div ref={element} className="surface" style={{
      ...box,
      borderStyle: 'solid',
      borderWidth: [top, right, bottom, left].map((n) => `${n * scale}px`).join(' '),
      borderImage: `url("${skin.url}") ${top} ${right} ${bottom} ${left} fill / 1 stretch`,
    }} />
  );
}
