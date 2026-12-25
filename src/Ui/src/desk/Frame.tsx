import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useStore, wantWallpaper } from '../model/store';
import { forget, paint, type Picture } from './frames';

/** What the picture depends on. Only glass changes with the place it is at. */
const keyOf = ({ look, scale, rect }: Picture, wall: unknown) =>
  [look, scale, rect.width, rect.height, devicePixelRatio, ...(look.material === 'glass' ? [rect.x, rect.y, wall] : [])];

/** The look's frame behind a panel: a still picture, painted again only when it would be another one. */
export function Frame({ look, scale, x, y, width, height, onReady }: { look: Picture['look']; scale: number; x: number; y: number; width: number; height: number; onReady: (brightness: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), painted = useRef<unknown[] | null>(null);
  const [failed, setFailed] = useState(false);
  const paused = useStore((s) => s.paused), wallpaper = useStore((s) => (look.material === 'glass' ? s.wallpaper : null));

  useEffect(() => { if (look.material === 'glass') wantWallpaper(); }, [look.material]);
  useLayoutEffect(() => {
    const picture = { look, scale, rect: { x, y, width, height } }, key = keyOf(picture, wallpaper);
    // Nobody sees it right now, so a change can wait. The first one can't, or the panels would pop up one by one.
    if (painted.current && (paused || key.every((part, i) => part === painted.current![i]))) return;
    paint(canvas.current!, picture, (works, brightness) => {
      painted.current = key;
      setFailed(!works);
      onReady(brightness);
    });
  });
  useLayoutEffect(() => { const c = canvas.current!; return () => forget(c); }, []);

  return (
    <>
      {failed && <i className="surface-plain" style={{ inset: 0 }} />}
      <canvas ref={canvas} className="surface" hidden={failed} />
    </>
  );
}
