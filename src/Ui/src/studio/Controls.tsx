// The controls every setting is made of. All of them are ordinary form elements, so they work from the keyboard too.
import { useEffect, useId, useState, type ReactNode } from 'react';
import { useRecorder } from '../menu/recorder';

export function Card({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  return (
    <section className="group">
      <h3>{title}</h3>
      {note && <p className="note">{note}</p>}
      {children}
    </section>
  );
}

const Row = ({ label, hint, children, wide, htmlFor }: { label: ReactNode; hint?: string; children: ReactNode; wide?: boolean; htmlFor?: string }) => (
  <div className={wide ? 'control wide' : 'control'}>
    <label htmlFor={htmlFor}>{label}{hint && <small>{hint}</small>}</label>
    {children}
  </div>
);

interface RangeProps { label: string; hint?: string; value: number; min: number; max: number; step: number; unit?: string; onChange: (value: number) => void }

export function Range({ label, hint, value, min, max, step, unit, onChange }: RangeProps) {
  const id = useId(), factor = unit === '%' ? 100 : 1;
  const shown = String(Math.round(value * factor));
  const [typed, setTyped] = useState<string | null>(null);

  const accept = () => {
    const number = Number.parseFloat(typed ?? '');
    if (Number.isFinite(number)) onChange(Math.min(max, Math.max(min, number / factor)));
    setTyped(null);
  };

  const fill: Record<string, string> = { '--fill': `${((Math.min(max, Math.max(min, value)) - min) / (max - min)) * 100}%` };
  return (
    <Row label={label} hint={hint} htmlFor={id}>
      <input id={id} type="range" min={min} max={max} step={step} value={value} style={fill} onChange={(e) => onChange(e.target.valueAsNumber)} />
      <span className="number">
        <input aria-label={`${label}, exact`} inputMode="numeric" value={typed ?? shown} onChange={(e) => setTyped(e.target.value)} onFocus={(e) => e.target.select()}
          onBlur={accept} onKeyDown={(e) => { if (e.key === 'Enter') accept(); if (e.key === 'Escape') setTyped(null); }} />
        {unit}
      </span>
    </Row>
  );
}

const isColour = (text: string) => /^#?[0-9a-f]{6}$/i.test(text.trim());

export function Colour({ label, hint, value, onChange }: { label: string; hint?: string; value: string; onChange: (value: string) => void }) {
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <Row label={label} hint={hint} htmlFor={id}>
      <span className="colour">
        <input id={id} type="color" value={value} onChange={(e) => onChange(e.target.value)} />
        <input aria-label={`${label}, code`} spellCheck={false} maxLength={7} value={typed ?? value} onFocus={(e) => e.target.select()}
          onChange={(e) => { setTyped(e.target.value); if (isColour(e.target.value)) onChange(`#${e.target.value.trim().replace('#', '').toLowerCase()}`); }}
          onBlur={() => setTyped(null)} />
      </span>
    </Row>
  );
}

interface ChoiceProps<T extends string> { label: string; hint?: string; value: T; options: readonly (readonly [value: T, label: string])[]; onChange: (value: T) => void }

export function Choice<T extends string>({ label, hint, value, options, onChange }: ChoiceProps<T>) {
  const name = useId();
  return (
    <Row label={label} hint={hint} wide>
      <span className="choices" role="radiogroup" aria-label={label}>
        {options.map(([option, text]) => (
          <label key={option}>
            <input type="radio" name={name} checked={option === value} onChange={() => onChange(option)} />
            <span>{text}</span>
          </label>
        ))}
      </span>
    </Row>
  );
}

export function Toggle({ label, hint, value, onChange }: { label: ReactNode; hint?: string; value: boolean; onChange: (value: boolean) => void }) {
  const id = useId();
  return (
    <Row label={label} hint={hint} htmlFor={id}>
      <input id={id} type="checkbox" role="switch" className="switch" checked={value} onChange={(e) => onChange(e.target.checked)} />
    </Row>
  );
}

interface PickProps { label: string; hint?: string; value: string; groups: { title?: string; options: readonly (readonly [value: string, label: string])[] }[]; onChange: (value: string) => void }

/** One of so many that they only show when asked for. */
export function Pick({ label, hint, value, groups, onChange }: PickProps) {
  const id = useId();
  return (
    <Row label={label} hint={hint} htmlFor={id}>
      <select id={id} className="field" value={value} onChange={(e) => onChange(e.target.value)}>
        {groups.map(({ title, options }, i) => {
          const list = options.map(([option, text]) => <option key={option} value={option}>{text}</option>);
          return title ? <optgroup key={i} label={title}>{list}</optgroup> : list;
        })}
      </select>
    </Row>
  );
}

function Listening({ onHotkey }: { onHotkey: (hotkey: string) => void }) {
  const [shown] = useRecorder(onHotkey);
  return shown?.problem ?? (shown?.text || 'Press the keys…');
}

/** A key combination. Click it, then press the new one. */
export function Keys({ label, hint, value, onChange }: { label: string; hint?: string; value: string; onChange: (value: string) => void }) {
  const [listening, setListening] = useState(false);
  return (
    <Row label={label} hint={hint}>
      <span className="picture">
        {value && !listening && <button className="link" aria-label={`${label}: none`} onClick={() => onChange('')}>None</button>}
        <button className="button" aria-label={`${label}: ${listening ? 'listening' : value || 'none'}`} onClick={() => setListening(!listening)} onBlur={() => setListening(false)}
          onKeyDown={(e) => { if (e.key === 'Escape') setListening(false); }}>
          {listening ? <Listening onHotkey={(hotkey) => { onChange(hotkey); setListening(false); }} /> : value || 'Choose…'}
        </button>
      </span>
    </Row>
  );
}

export function Text({ label, hint, value, onChange }: { label: string; hint?: string; value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <Row label={label} hint={hint} htmlFor={id}>
      <input id={id} className="field" spellCheck={false} maxLength={40} value={value} onChange={(e) => onChange(e.target.value)} />
    </Row>
  );
}

export function Picture({ label, hint, file, onChoose, onRemove }: { label: string; hint?: string; file: string; onChoose: () => void; onRemove: () => void }) {
  return (
    <Row label={label} hint={hint}>
      <span className="picture">
        {file && <><em title={file}>{file.startsWith('@') ? 'Comes with the dock' : file}</em><button className="link" aria-label={`${label}: remove`} onClick={onRemove}>Remove</button></>}
        <button className="button" aria-label={`${label}: ${file ? 'change' : 'choose'}`} onClick={onChoose}>{file ? 'Change…' : 'Choose…'}</button>
      </span>
    </Row>
  );
}

/** A button that asks once more before it does something that cannot be undone. */
export function Confirm({ label, question, yes, onYes, className = 'button' }: { label: string; question: string; yes: string; onYes: () => void; className?: string }) {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return;
    const stop = (e: KeyboardEvent) => { if (e.key === 'Escape') setAsking(false); };
    addEventListener('keydown', stop);
    return () => removeEventListener('keydown', stop);
  }, [asking]);
  if (!asking) return <button className={className} onClick={() => setAsking(true)}>{label}</button>;
  return (
    <span className="confirm" role="alertdialog" aria-label={question}>
      {question}
      <button className="button danger" autoFocus onClick={() => { setAsking(false); onYes(); }}>{yes}</button>
      <button className="button" onClick={() => setAsking(false)}>Keep it</button>
    </span>
  );
}
