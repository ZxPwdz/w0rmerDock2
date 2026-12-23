import { useEffect, useRef } from 'react';

/** Types a new name. Enter or clicking elsewhere keeps it, Esc does not. */
export function NameField({ value, onDone }: { value: string; onDone: (name: string | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const typed = useRef(value);
  const finished = useRef(false);
  const report = useRef(onDone);
  report.current = onDone;

  const finish = (keep: boolean) => {
    if (finished.current) return;
    finished.current = true;
    const name = typed.current.trim();
    report.current(keep && name && name !== value ? name : null);
  };

  useEffect(() => {
    input.current!.focus();
    input.current!.select();
    return () => finish(true); // closed by a click somewhere else
  }, []);

  return (
    <input ref={input} className="field name-field" defaultValue={value} maxLength={60} spellCheck={false}
      onChange={(e) => { typed.current = e.target.value; }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(true);
        if (e.key === 'Escape') finish(false);
      }}
      onBlur={() => finish(true)} />
  );
}
