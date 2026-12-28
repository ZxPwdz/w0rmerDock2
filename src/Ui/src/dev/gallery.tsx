// Every look at real size over the wallpaper, with real icons. For development only: npm run dev, then /gallery.html
// ?only=<id>,<id> shows some looks, ?special or ?cursex only those of that group, ?icons=<n> fewer icons, ?gap=<n> the space between them.
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Config } from '../model/config';
import { edgeAt, Plate, themeStyle } from '../plate/Plate';
import { Front } from '../surface/Front';
import type { Wallpaper } from '../surface/renderer';
import { SurfaceView } from '../surface/view';
import { completeTheme, type Theme } from '../theme/theme';

const query = new URLSearchParams(location.search), gap = Number(query.get('gap') ?? 10);
const STRIP = 200;

function Row({ theme, config, wall }: { theme: Theme; config: Config; wall: Wallpaper }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<SurfaceView>(null);
  const icons = config.items.slice(0, Number(query.get('icons') ?? 22));
  const size = 52;
  const first = theme.logoRoom + theme.padX, width = first + icons.length * (size + gap) - gap + theme.padX, height = size + 2 * theme.padY;
  const x = Math.round((1920 - width) / 2), y = Math.round((STRIP - height) / 2);

  useEffect(() => {
    if (theme.skin) return;
    const v = (view.current = new SurfaceView(canvas.current!));
    v.setWallpaper(wall);
    v.setTheme(theme, query.get('still') === null);
    v.place({ x, y, width, height }, 1, { x: 0, y: wall.height - STRIP });
    return () => v.dispose();
  }, [theme, wall]);

  const point = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    view.current?.point({ x: e.clientX - r.left - 960, y: e.clientY - r.top - STRIP / 2 });
    view.current?.guide(e.clientX - r.left - 960);
  };

  return (
    <div style={{ ...themeStyle(theme), position: 'relative', width: 1920, height: STRIP, overflow: 'hidden', background: `url(wallpaper) 0 ${STRIP - wall.height}px` }}
      onPointerMove={point} onPointerLeave={() => { view.current?.point(null); view.current?.guide(null); }} onClick={(e) => view.current?.send(e.clientX - 960)}>
      <span style={{ position: 'absolute', left: 8, top: 6, font: '13px Segoe UI', color: '#888' }}>{theme.name}</span>
      {!theme.skin && <canvas ref={canvas} style={{ position: 'absolute' }} />}
      <div className="front" style={{ transform: `translate(${x}px, ${y}px)` }}><Front theme={theme} size={size} height={height} /></div>
      {icons.map((item, i) => (
        <div key={item.id} style={{
          position: 'absolute', left: x + first + i * (size + gap), top: y + theme.padY, width: size, height: size,
          '--edge': edgeAt(theme, (first + i * (size + gap) + size / 2) / width) ?? theme.accent,
        } as React.CSSProperties}>
          <Plate theme={theme} icon={item.icon} shape={item.iconShape} />
        </div>
      ))}
    </div>
  );
}

function Gallery() {
  const [data, setData] = useState<{ themes: Theme[]; config: Config; wall: Wallpaper }>();
  useEffect(() => {
    void (async () => {
      const [themes, config] = await Promise.all(['themes', 'config'].map((n) => fetch(`/dev/${n}`).then((r) => r.json())));
      const image = new Image();
      image.src = 'wallpaper';
      await image.decode();
      setData({ themes: themes.map(completeTheme), config, wall: { image, width: image.naturalWidth, height: image.naturalHeight } });
    })();
  }, []);
  const only = query.get('only')?.split(',');
  return data?.themes.filter((t) => !t.skin && (!only || only.includes(t.id)) && (['special', 'cursex'].every((group) => !query.has(group) || t.group === group)))
    .map((t) => <Row key={t.id} theme={t} config={data.config} wall={data.wall} />);
}

createRoot(document.getElementById('root')!).render(<Gallery />);
