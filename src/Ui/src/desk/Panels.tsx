// What the panels show. All of them are drawn at one size; the box around them makes them larger or smaller.
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { timeOf, useNow } from '../model/clock';
import type { DeskPanel, PanelKind } from '../model/config';
import { themeOf, useStore } from '../model/store';
import { Head } from './Head';
import { firstDay, sameDay, sheet } from './month';
import { NotePanel } from './NotePanel';
import { PAD, WIDTH } from './place';
import { bytes, graph, hasGraphics, roof, speed, useReadings, type Measure } from './readings';

const ROOM = WIDTH - 2 * PAD.x;
const useTime = () => useNow(!useStore((s) => s.paused));

// ---- clock ----------------------------------------------------------------------------------------------------------

const Digits = ({ hours, minutes, half }: { hours: string; minutes: string; half?: string }) => <><span>{hours}<i>:</i>{minutes}</span>{half && <small>{half}</small>}</>;

function Clock() {
  const now = useTime(), hours24 = useStore((s) => s.hours24), font = useStore((s) => themeOf(s).font), { hours, minutes, half } = timeOf(now, hours24);
  // As large as the look's font fits into the width, measured with the widest time there is, or it would jump at ten o'clock.
  const ghost = useRef<HTMLDivElement>(null), [size, setSize] = useState(0);
  useLayoutEffect(() => setSize((100 * ROOM) / ghost.current!.offsetWidth), [hours24, font]);
  return (
    <div className="clock">
      <div ref={ghost} className="time ghost" aria-hidden><Digits hours="00" minutes="00" half={hours24 ? undefined : 'AM'} /></div>
      <time className="time" style={{ fontSize: size }}><Digits hours={hours} minutes={minutes} half={hours24 ? undefined : half} /></time>
      <p><b>{now.toLocaleDateString('en', { weekday: 'long' })}</b><span>{now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}</span></p>
    </div>
  );
}

// ---- graphs ---------------------------------------------------------------------------------------------------------

const GRAPH = { width: 140, height: 46 };
const COUPLE = 'The last two minutes';

/** A large number, what it is of, and what it has been in the last couple of minutes. */
function Meter({ measure, name, value, unit, top }: { measure: Measure; name: string; value: string | undefined; unit: string; top?: number }) {
  const past = useReadings((s) => s.past[measure]), { width, height } = GRAPH, fade = useId();
  const { line, area } = graph(past, top ?? roof(past), width, height);
  return (
    <div className="meter" data-measure={measure}>
      <div><p><b>{value ?? '–'}</b>{value !== undefined && <small>{unit}</small>}</p><span>{name}</span></div>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-label={COUPLE}>
        <linearGradient id={fade} x2="0" y2="1"><stop offset="0" /><stop offset="1" /></linearGradient>
        <path className="ground" d={`M0 ${height - 0.5}H${width}`} />
        <path className="area" d={area} style={{ fill: `url(#${fade})` }} />
        <path className="casing" d={line} />
        <path className="line" d={line} />
      </svg>
    </div>
  );
}

function System() {
  const now = useReadings((s) => s.now), graphics = useReadings(hasGraphics);
  const percent = (n: number | undefined) => (n == null ? undefined : String(n));
  return (
    <>
      <Head>System</Head>
      <Meter measure="cpu" name="Processor" value={percent(now?.cpu)} unit="%" top={100} />
      {graphics && <Meter measure="gpu" name="Graphics" value={percent(now?.gpu)} unit="%" top={100} />}
      <Meter measure="memory" name={now ? `Memory, ${bytes(now.memoryUsed).join(' ')}` : 'Memory'} value={percent(now?.memory)} unit="%" top={100} />
    </>
  );
}

function Network() {
  const now = useReadings((s) => s.now), [down, downUnit] = now?.down == null ? [] : speed(now.down), [up, upUnit] = now?.up == null ? [] : speed(now.up);
  return (
    <>
      <Head>Network</Head>
      <Meter measure="down" name="Download" value={down} unit={downUnit ?? ''} />
      <Meter measure="up" name="Upload" value={up} unit={upUnit ?? ''} />
    </>
  );
}

// ---- drives ---------------------------------------------------------------------------------------------------------

/** With less than this share left, a drive is nearly full. */
const SCARCE = 0.1;

function Drives() {
  const drives = useReadings((s) => s.now?.drives);
  return (
    <>
      <Head>Drives</Head>
      {drives?.map(({ name, label, free, total }) => (
        <div key={name} className="drive" data-scarce={free / total < SCARCE || undefined}>
          <p><b>{name}</b><span>{label}</span><small><em>{bytes(free).join(' ')}</em> free of {bytes(total).join(' ')}</small></p>
          <i><i style={{ width: `${(100 * (total - free)) / total}%` }} /></i>
        </div>
      ))}
    </>
  );
}

// ---- calendar -------------------------------------------------------------------------------------------------------

const Arrow = ({ back }: { back?: boolean }) => <svg viewBox="0 0 12 12"><path d={back ? 'M7.5 2.5 4 6l3.5 3.5' : 'M4.5 2.5 8 6l-3.5 3.5'} /></svg>;

function Calendar() {
  const now = useTime(), [off, setOff] = useState(0); // in months from this one
  const month = new Date(now.getFullYear(), now.getMonth() + off, 1), days = sheet(month.getFullYear(), month.getMonth(), firstDay());
  return (
    <>
      <Head>
        <button className="desk-title" title={off ? 'Back to today' : undefined} onClick={() => setOff(0)}>{month.toLocaleDateString('en', { month: 'long', year: 'numeric' })}</button>
        <button className="arrow" aria-label="The month before" onClick={() => setOff(off - 1)}><Arrow back /></button>
        <button className="arrow" aria-label="The month after" onClick={() => setOff(off + 1)}><Arrow /></button>
      </Head>
      <div className="month">
        {days.slice(0, 7).map(({ date }) => <b key={date.getDay()}>{date.toLocaleDateString('en', { weekday: 'short' }).slice(0, 2)}</b>)}
        {days.map(({ date, inside }) => (
          <span key={date.getTime()} data-other={!inside || undefined} data-weekend={date.getDay() % 6 === 0 || undefined} data-today={sameDay(date, now) || undefined}>{date.getDate()}</span>
        ))}
      </div>
    </>
  );
}

export const contentOf: Record<PanelKind, (props: { panel: DeskPanel }) => ReactNode> = {
  clock: Clock, system: System, network: Network, drives: Drives, calendar: Calendar, note: NotePanel,
};
