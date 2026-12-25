import { useLayoutEffect, useRef } from 'react';
import { Frame } from '../desk/Frame';
import type { Rect } from '../dock/layout';
import type { Theme } from '../theme/theme';
import { SCALE } from './look';

/**
 * The bar's body: a still picture. Its place changes in the moment its picture does, and not a frame earlier. When the bar has
 * become wider or narrower, the new picture starts out with the old width.
 */
export function Ground({ look, body, onReady }: { look: Theme; body: Rect; onReady: (brightness: number) => void }) {
  const box = useRef<HTMLDivElement>(null), at = useRef<Rect | null>(null);

  const place = () => {
    const before = at.current;
    at.current = body;
    Object.assign(box.current!.style, { left: `${body.x}px`, top: `${body.y}px`, width: `${body.width}px`, height: `${body.height}px` });
    if (before && before.width !== body.width && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      box.current!.animate([{ transform: `scaleX(${before.width / body.width})` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.3, 0, .2, 1)' });
    }
  };
  useLayoutEffect(() => { if (at.current?.width === body.width) place(); }, [body]); // only moved: the picture may stay the same

  return <div ref={box} className="ground"><Frame look={look} scale={SCALE} {...body} onReady={(brightness) => { place(); onReady(brightness); }} /></div>;
}
