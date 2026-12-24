import { useNow, timeOf } from '../model/clock';
import type { Item, WidgetKind } from '../model/config';
import { useStore } from '../model/store';
import type { Theme } from '../theme/theme';
import { Plate } from './Plate';
import './widget.css';

/** A little instrument in the place of an icon, in the colours of the look. It is only drawn again when it has something new to say. */
export const WidgetIcon = ({ theme, item }: { theme: Theme; item: Item }) => (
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
