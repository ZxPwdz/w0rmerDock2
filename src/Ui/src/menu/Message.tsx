import { useEffect, useRef } from 'react';
import type { Rect } from '../dock/layout';
import type { Toast } from '../dock/ui';
import type { Edge } from '../model/config';
import { Floating } from './Floating';
import './message.css';

/** A message that goes away by itself, but not while the mouse is on it. */
export function Message({ toast, anchor, edge, close }: { toast: Toast; anchor: Rect; edge: Edge; close: () => void }) {
  const timer = useRef(0);
  const stay = () => clearTimeout(timer.current);
  const leave = (seconds: number) => {
    stay();
    timer.current = window.setTimeout(close, seconds * 1000);
  };
  useEffect(() => { leave(toast.seconds ?? 6); return stay; }, [toast]);
  return (
    <Floating anchor={anchor} edge={edge} className="toast">
      <div onPointerEnter={stay} onPointerLeave={() => leave(3)}>
        <span>{toast.text}</span>
        {(toast.actions ?? [{ label: 'OK', act: () => {} }]).map(({ label, act }) => (
          <button key={label} onClick={() => { close(); act(); }}>{label}</button>
        ))}
      </div>
    </Floating>
  );
}
