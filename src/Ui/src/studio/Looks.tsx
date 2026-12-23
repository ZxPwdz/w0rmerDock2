import { memo, useEffect, useRef, useState } from 'react';
import { useStore } from '../model/store';
import type { Theme } from '../theme/theme';
import { duplicate, importLook, select, useLook } from './editor';
import { Thumbnail } from './Preview';

/** Every look there is, each on a piece of your own desktop. */
export function Looks() {
  const themes = useStore((s) => s.themes), look = useLook();
  // The one being changed is shown the way it is now, not the way it was saved.
  const shown = themes.map((t) => (t.id === look.id ? look : t));
  const groups = [['Built in', shown.filter((t) => t.builtIn)], ['Yours', shown.filter((t) => !t.builtIn)]] as const;
  return (
    <>
      <div className="looks">
        {groups.map(([title, looks]) => looks.length > 0 && (
          <section key={title}>
            <h4>{title}</h4>
            {looks.map((t) => <LookButton key={t.id} theme={t} chosen={t.id === look.id} />)}
          </section>
        ))}
      </div>
      <footer>
        <button className="button" onClick={() => void duplicate()}>New look</button>
        <button className="button" onClick={() => void importLook()}>Import…</button>
      </footer>
    </>
  );
}

const LookButton = memo(function LookButton({ theme, chosen }: { theme: Theme; chosen: boolean }) {
  const button = useRef<HTMLButtonElement>(null);
  const [hovered, setHovered] = useState(false);
  useEffect(() => { if (chosen) button.current?.scrollIntoView({ block: 'nearest' }); }, [chosen]);
  return (
    <button ref={button} className="look" aria-pressed={chosen} onClick={() => void select(theme.id)}
      onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}>
      <Thumbnail theme={theme} moving={hovered} />
      <span>{theme.name}</span>
    </button>
  );
});
