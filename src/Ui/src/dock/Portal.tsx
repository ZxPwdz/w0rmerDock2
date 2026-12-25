// A ring of light that opens around an app when it is started, with sparks flying off. Its glow lies behind all icons, the
// ring in front of the ones beside it. It is painted once; after that the graphics card only turns, grows and fades the
// finished pictures. A second later it is gone, and so is its cost.
import type { CSSProperties } from 'react';
import { useArea } from './areas';
import { ui, type Ui } from './ui';
import './portal.css';

/** Its pictures were drawn around a plate 60 wide, and reach this far from the middle. */
const PLATE = 60, REACH = { x: 118, y: 104 };

/** Where each spark ends up, seen from the middle, how large it is and when it leaves. Every other one is hollow. */
const sparks = [
  [31, -86, 6, 0], [-30, -84, 3.4, 60], [-66, -70, 4.4, 20], [-46, -60, 6, 90], [47, -61, 6.6, 40], [66, -73, 4, 100], [46, -76, 3, 0], [75, -57, 2.6, 130],
  [-76, -38, 5, 50], [77, -41, 4, 10], [-81, 52, 5.4, 30], [-67, 72, 4.4, 110], [-37, 69, 5, 70], [51, 58, 5.4, 20], [70, 71, 5, 60], [84, 44, 3.4, 90], [-54, 46, 3, 120], [58, 40, 3.6, 40],
];

/** An arc around the middle, between two angles in degrees; 0 is at the right, and it goes on clockwise. */
const arc = (radius: number, from: number, to: number) => {
  const at = (degrees: number) => [Math.cos, Math.sin].map((f) => (radius * f((degrees * Math.PI) / 180)).toFixed(2)).join(' ');
  return `M${at(from)}A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${at(to)}`;
};

const Picture = ({ name, children }: { name: string; children: React.ReactNode }) => (
  <svg className={`portal-${name}`} viewBox={`${-REACH.x} ${-REACH.y} ${2 * REACH.x} ${2 * REACH.y}`} fill="none">{children}</svg>
);

export function Portal({ launch: { key, at }, strength }: { launch: NonNullable<Ui['launch']>; strength: number }) {
  const k = at.size / PLATE, box = { x: at.x - REACH.x * k, y: at.y - REACH.y * k, width: 2 * REACH.x * k, height: 2 * REACH.y * k };
  useArea(box);
  const style = { left: box.x, top: box.y, width: box.width, height: box.height, '--strength': Math.min(1, 0.35 + strength) } as CSSProperties;
  return <>
    <div className="portal" style={style}><i className="portal-glow" /></div>
    <div className="portal portal-front" style={style} onAnimationEnd={(e) => { if (e.target === e.currentTarget && ui.get().launch?.key === key) ui.set({ launch: null }); }}>
      <Picture name="outer">
        <path d={`${arc(59, 206, 334)}${arc(59, 26, 154)}`} stroke="currentColor" strokeWidth="1.5" />
        <path d={`${arc(59, 238, 296)}${arc(59, 60, 118)}`} stroke="#ff9d92" strokeWidth="1.2" />
      </Picture>
      <Picture name="ring">
        <path d={`${arc(46.5, 208, 306)}${arc(46.5, 309, 332)}${arc(46.5, 27, 108)}${arc(46.5, 111, 128)}${arc(46.5, 131, 152)}`} stroke="currentColor" strokeWidth="7" />
        <path d={`${arc(48.2, 209, 305.4)}${arc(48.2, 309.6, 331)}${arc(48.2, 28, 107.4)}${arc(48.2, 111.6, 127.4)}${arc(48.2, 131.6, 151)}`} stroke="#ffd2cb" strokeWidth="3" />
      </Picture>
      <Picture name="side">
        <path d={`${arc(46, 336, 383)}${arc(46, 157, 204)}`} stroke="currentColor" strokeWidth="5.6" opacity=".85" />
        <path d={`${arc(46, 336, 383)}${arc(46, 157, 204)}`} stroke="#12000a" strokeWidth="6" strokeDasharray="1 8.4" opacity=".5" />
        <path d={`${arc(39.6, 244, 296)}${arc(39.6, 330, 390)}${arc(39.6, 64, 116)}${arc(39.6, 150, 210)}`} stroke="#ff5a4c" strokeWidth="1.1" opacity=".85" />
      </Picture>
      {sparks.map(([x, y, size, wait], i) => (
        <i key={`${x} ${y}`} className="portal-spark" data-hollow={i % 2 || undefined}
          style={{ '--x': `${x * k}px`, '--y': `${y * k}px`, '--wait': `${wait}ms`, width: Math.max(2, size * k * 0.85), height: Math.max(2, size * k * 0.85) } as CSSProperties} />
      ))}
    </div>
  </>;
}
