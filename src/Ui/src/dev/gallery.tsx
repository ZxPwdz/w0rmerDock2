// Every look at real size over the wallpaper, with real icons. For development only: npm run dev, then /gallery.html
// ?only=<id> shows one look, ?width=<px> changes the bar.
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Config } from '../model/config';
import { Plate, themeStyle } from '../plate/Plate';
import type { Wallpaper } from '../surface/renderer';
import { SurfaceView } from '../surface/view';
import { completeTheme, reach, type Theme } from '../theme/theme';

const query = new URLSearchParams(location.search);
const STRIP = 200;

function Row({ theme, config, wall }: { theme: Theme; config: Config; wall: Wallpaper }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<SurfaceView>(null);
  const icons = config.items.slice(0, Number(query.get('icons') ?? 22));
  const size = 52, gap = 10;
  const width = icons.length * (size + gap) - gap + 2 * theme.padX, height = size + 2 * theme.padY;
  const x = Math.round((1920 - width) / 2), y = Math.round((STRIP - height) / 2);
  const m = reach(theme), margin = Math.max(m.side, m.top, m.bottom);

  useEffect(() => {
    if (theme.skin) return;
    const v = (view.current = new SurfaceView(canvas.current!));
    v.setWallpaper(wall);
    v.setTheme(theme, query.get('still') === null);
    v.place(width + 2 * margin, height + 2 * margin, { x: margin, y: margin, width, height }, { x: x - margin, y: 680 - STRIP + y - margin });
    return () => v.dispose();
  }, [theme, wall]);

  const point = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    view.current?.point({ x: e.clientX - r.left - 960, y: e.clientY - r.top - STRIP / 2 });
  };

  return (
    <div style={{ ...themeStyle(theme), position: 'relative', width: 1920, height: STRIP, overflow: 'hidden', background: `url(wallpaper) 0 ${STRIP - 680}px` }}
      onPointerMove={point} onPointerLeave={() => view.current?.point(null)}>
      <span style={{ position: 'absolute', left: 8, top: 6, font: '13px Segoe UI', color: '#888' }}>{theme.name}</span>
      {!theme.skin && <canvas ref={canvas} style={{ position: 'absolute', left: x - margin, top: y - margin, width: width + 2 * margin, height: height + 2 * margin }} />}
      {icons.map((item, i) => (
        <div key={item.id} style={{ position: 'absolute', left: x + theme.padX + i * (size + gap), top: y + theme.padY, width: size, height: size }}>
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
  return data?.themes.filter((t) => !t.skin && (!only || only.includes(t.id)))
    .map((t) => <Row key={t.id} theme={t} config={data.config} wall={data.wall} />);
}

createRoot(document.getElementById('root')!).render(<Gallery />);
