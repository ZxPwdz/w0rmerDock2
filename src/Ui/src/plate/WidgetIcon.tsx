import { useId } from 'react';
import { gaugeStyle } from '../dock/layout';
import { useNow, timeOf } from '../model/clock';
import type { Item, WidgetKind } from '../model/config';
import { useStore } from '../model/store';
import type { GaugeStyle, Theme } from '../theme/theme';
import { Plate } from './Plate';
import './widget.css';

/** A little instrument in the place of an icon, in the colours of the look. It is only drawn again when it has something new to say. */
export const WidgetIcon = ({ theme, item }: { theme: Theme; item: Item }) => gaugeStyle(theme, item) !== 'plate' ? <Instrument kind={item.widget!} style={theme.gauge} /> : (
  <Plate theme={theme}>
    <svg className="widget" viewBox="0 0 52 52">
      {item.widget === 'notes' ? <Sheet /> : item.widget !== 'clock' ? <Gauge kind={item.widget!} /> : item.face === 'hands' ? <Hands /> : <Digits />}
    </svg>
  </Plate>
);

function Digits() {
  const { hours, minutes } = timeOf(useNow(), useStore((s) => s.hours24));
  return <><text className="hours" x="26" y="24.5">{hours}</text><text className="minutes" x="26" y="44.5">{minutes}</text></>;
}

function Hands() {
  const now = useNow(), minutes = now.getMinutes(), hours = now.getHours() % 12;
  return (
    <>
      <circle className="track" cx="26" cy="26" r="21" />
      {Array.from({ length: 12 }, (_, i) => <path key={i} className="tick" d={i % 3 ? 'M26 7.6v2' : 'M26 7.6v4'} transform={`rotate(${i * 30} 26 26)`} />)}
      <path className="hand" d="M26 27.5V15.5" transform={`rotate(${hours * 30 + minutes / 2} 26 26)`} />
      <path className="hand long" d="M26 28.5V9.5" transform={`rotate(${minutes * 6} 26 26)`} />
      <circle className="hub" cx="26" cy="26" r="2.2" />
    </>
  );
}

/** A written sheet with a folded corner. */
const Sheet = () => (
  <>
    <path className="track sheet" d="M14 11.5a3 3 0 0 1 3-3h13.5l7.5 7.5v24.5a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3z" />
    <path className="hand" d="M30.5 8.5V13a3 3 0 0 0 3 3H38" />
    <path className="hand" d="M20 23.5h12M20 29.5h12M20 35.5h7" />
  </>
);

const short: Record<Exclude<WidgetKind, 'clock' | 'notes'>, string> = { cpu: 'CPU', gpu: 'GPU', memory: 'RAM' };
/** Three quarters of a circle, open at the bottom. */
const ARC = 'M11.15 40.85a21 21 0 1 1 29.7 0';
const BUSY = 85;

function Gauge({ kind }: { kind: WidgetKind }) {
  const name = kind as keyof typeof short, value = useStore((s) => s.system?.[name]);
  return (
    <g data-busy={(value ?? 0) >= BUSY || undefined}>
      <path className="track" d={ARC} />
      {!!value && <path className="load" d={ARC} pathLength="100" strokeDasharray={`${value} 200`} />}
      <text className="value" x="26" y="32">{value ?? '–'}</text>
      <text className="unit" x="26" y="46.5">{short[name]}</text>
    </g>
  );
}

// ---- gauges that are no icons, but instruments let into the bar -----------------------------------------------------------

/** Their size, in the units of an icon 52 wide: the ring itself, and all of it. */
const sizes = { ring: { ring: 28.8, wide: 3.8 }, halo: { ring: 37.4, wide: 4.6 }, housing: { ring: 31.6, wide: 3.6 } };
const point = (radius: number, turn: number) => [26 + radius * Math.sin(turn), 26 - radius * Math.cos(turn)].map((n) => n.toFixed(2)).join(' ');
const EIGHTH = Math.PI / 4;
/** The eight sides of the housing, from the top to the right and around, and how much light falls on each. */
const facets = [0.8, 0.5, 0.3, 0.17, 0.13, 0.2, 0.42, 0.92].map((light, i) => {
  const from = i * EIGHTH, to = from + EIGHTH;
  return { light, d: `M${point(43.4, from)}L${point(43.4, to)}L${point(37.4, to)}L${point(37.4, from)}Z`, rim: `M${point(42.8, from)}L${point(42.8, to)}`, inner: `M${point(37.7, from)}L${point(37.7, to)}` };
});

/** A full circle with the load as an arc of light, from the top. */
function Instrument({ kind, style }: { kind: WidgetKind; style: GaugeStyle }) {
  const id = useId(), name = kind as keyof typeof short, value = useStore((s) => s.system?.[name]);
  const { ring, wide } = sizes[style as keyof typeof sizes], circle = { cx: 26, cy: 26, r: ring }, large = style === 'halo' ? 1.12 : 1;
  /** Once around from the top. */
  const arc = { d: `M26 ${26 - ring}a${ring} ${ring} 0 0 1 0 ${2 * ring}a${ring} ${ring} 0 0 1 0 ${-2 * ring}`, pathLength: 100, strokeDasharray: `${value} 200` };
  return (
    <svg className={`widget instrument instrument-${style}`} viewBox="0 0 52 52" data-busy={(value ?? 0) >= BUSY || undefined}>
      <defs>
        <radialGradient id={`${id}dark`} gradientUnits="userSpaceOnUse" cx="26" cy="18" r={ring + 6}><stop stopColor="#16161a" /><stop offset=".7" stopColor="#070708" /><stop offset="1" stopColor="#020203" /></radialGradient>
        <linearGradient id={`${id}heat`} gradientUnits="userSpaceOnUse" x1="26" y1={26 - ring} x2="26" y2={26 + ring}>
          <stop className="hot" /><stop className="warm" offset=".34" /><stop className="deep" offset="1" />
        </linearGradient>
      </defs>
      {style === 'housing' && (
        <g className="housing">
          <path className="under" d={`M${Array.from({ length: 8 }, (_, i) => point(44.6, i * EIGHTH)).join('L')}Z`} />
          {facets.map(({ d, light, rim, inner }) => (
            <g key={d} style={{ '--lit': light } as React.CSSProperties}><path className="facet" d={d} /><path className="rim" d={rim} /><path className="inner" d={inner} /></g>
          ))}
        </g>
      )}
      <circle cx="26" cy="26" r={ring + wide / 2 + (style === 'housing' ? 2.6 : 1.6)} fill={`url(#${id}dark)`} />
      <circle className="bed" {...circle} strokeWidth={wide} />
      {!!value && <><path className="glow" {...arc} strokeWidth={wide} /><path className="load" {...arc} style={{ stroke: `url(#${id}heat)`, strokeWidth: wide }} /><path className="wire" {...arc} /></>}
      {Array.from({ length: style === 'halo' ? 12 : 4 }, (_, i) => (style === 'halo'
        ? <path key={i} className="tick" d={`M26 ${26 - ring + 5.4}v${i % 3 ? 2 : 3.6}`} transform={`rotate(${i * 30} 26 26)`} />
        : <path key={i} className="notch" d={`M26 ${26 - ring - wide / 2 - 0.2}v${wide + 0.4}`} transform={`rotate(${45 + i * 90} 26 26)`} />))}
      {style === 'halo' && <circle className="within" cx="26" cy="26" r={ring - 5} />}
      <g transform={`translate(26 26) scale(${large}) translate(-26 -26)`}>
        <text className="value" x="26" y="31">{value ?? '–'}</text>
        <text className="unit" x="26" y="42.6">{short[name]}</text>
      </g>
    </svg>
  );
}
