import { Fragment, useEffect } from 'react';
import { useStore } from '../model/store';
import { sections, type Field, type Section, type Theme } from '../theme/theme';
import { Card, Choice, Colour, Confirm, Picture, Range, Text, Toggle } from './Controls';
import { change, choosePicture, duplicate, exportLook, redo, remove, undo, useEditor, useLook } from './editor';
import { Stage } from './Preview';

export function LookEditor() {
  const look = useLook();
  const canUndo = useEditor((s) => s.past.length > 0), canRedo = useEditor((s) => s.future.length > 0);
  const several = useStore((s) => s.themes.length > 1);

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (!e.ctrlKey || (e.target as Element).matches('input:not([type]), input[inputmode]')) return; // a text field has an undo of its own
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) undo();
      else if (key === 'y' || key === 'z') redo();
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', keys);
    return () => removeEventListener('keydown', keys);
  }, []);

  const shown = sections.filter((s) => s.when?.(look) ?? true);
  return (
    <>
      <Stage theme={look} />
      <header className="look-head">
        {look.builtIn
          ? <h2>{look.name}<small>Comes with the dock. Change anything and you get a copy of your own.</small></h2>
          : <input className="look-name" aria-label="Name of this look" spellCheck={false} maxLength={40} value={look.name} onChange={(e) => change({ name: e.target.value })} />}
        <button className="button icon" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!canUndo} onClick={undo}><Bend /></button>
        <button className="button icon" title="Redo (Ctrl+Y)" aria-label="Redo" disabled={!canRedo} onClick={redo}><Bend forward /></button>
        <button className="button" onClick={() => void duplicate()}>Duplicate</button>
        <button className="button" onClick={() => void exportLook()}>Export…</button>
        {!look.builtIn && several && <Confirm key={look.id} label="Delete" question="Delete this look for good?" yes="Delete" onYes={() => void remove()} />}
      </header>
      <div className="columns">
        {(['left', 'right'] as const).map((side) => (
          <div key={side}>{shown.filter((s) => s.side === side).map((s) => <Settings key={s.title} section={s} look={look} />)}</div>
        ))}
      </div>
    </>
  );
}

function Settings({ section, look }: { section: Section; look: Theme }) {
  const animations = useStore((s) => s.config.animations);
  // Or one would wonder why these seem to do so little.
  const turnedDown = section.title === 'Living effects' && animations < 1;
  return (
    <Card title={section.title} note={turnedDown ? `The animations of the whole dock are ${animations ? `at ${Math.round(animations * 100)} %` : 'off'} right now. See "Dock" to turn them up.` : undefined}>
      {section.title === 'Colour' && <Presets look={look} />}
      {section.fields.map((field) => <Fragment key={field.key}><Setting field={field} look={look} /></Fragment>)}
    </Card>
  );
}

function Setting({ field, look }: { field: Field; look: Theme }) {
  const { key, label, hint } = field, value = look[key] as never;
  const set = (to: unknown) => change({ [key]: to });
  switch (field.kind) {
    case 'range': return <Range label={label} hint={hint} value={value} min={field.min} max={field.max} step={field.step} unit={field.unit} onChange={set} />;
    case 'colour': return (
      <Colour label={label} hint={hint} value={value}
        // While both accents are the same they stay the same; the second is only for those who want two.
        onChange={(to) => change(key === 'accent' && look.accent2 === look.accent ? { accent: to, accent2: to } : { [key]: to })} />
    );
    case 'choice': return <Choice label={label} hint={hint} value={value} options={field.options as [never, string][]} onChange={set} />;
    case 'toggle': return <Toggle label={label} hint={hint} value={value} onChange={set} />;
    case 'text': return <Text label={label} hint={hint} value={value} onChange={set} />;
    case 'picture': return <Picture label={label} hint={hint} file={value} onChoose={() => void choosePicture(key as 'skin')} onRemove={() => set('')} />;
  }
}

/** Recolouring a skin used to mean another Photoshop file; now it is one click. */
const presets: [name: string, accent: string, accent2?: string][] = [
  ['Red', '#ff0000'], ['Orange', '#ff7a00'], ['Gold', '#ffc400'], ['Green', '#21e06a'], ['Cyan', '#00e5ff'],
  ['Blue', '#1f7bff'], ['Purple', '#9a4dff'], ['Pink', '#ff2bd6'], ['White', '#ffffff'],
  ['Blue and pink', '#00a2ff', '#ff00c8'], ['Fire', '#ff2a00', '#ffb300'], ['Toxic', '#b6ff00', '#00e0a4'], ['Violet and cyan', '#8a2bff', '#00d5ff'],
];

const Presets = ({ look }: { look: Theme }) => (
  <div className="presets">
    {presets.map(([name, accent, accent2 = accent]) => (
      <button key={name} title={name} aria-label={name} aria-pressed={look.accent === accent && look.accent2 === accent2}
        style={{ background: accent === accent2 ? accent : `linear-gradient(120deg, ${accent} 30%, ${accent2} 70%)` }}
        onClick={() => change({ accent, accent2 })} />
    ))}
  </div>
);

const Bend = ({ forward }: { forward?: boolean }) => (
  <svg viewBox="0 0 16 16" style={forward ? { transform: 'scaleX(-1)' } : undefined}><path d="M6 3 2.5 6.5 6 10M3 6.5h6.2a4 4 0 0 1 0 8H7" /></svg>
);
