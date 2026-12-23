import { motion } from 'motion/react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useArea } from '../dock/areas';
import { expand, placeNear } from '../dock/geometry';
import type { Rect } from '../dock/layout';
import { useRoom } from '../dock/room';
import type { Edge } from '../model/config';

/** How far the shadow of a card reaches, see ui.css. */
const SHADOW = { side: 25, top: 17, bottom: 33 };

interface Props {
  name: string;
  anchor: Rect;
  edge: Edge;
  gap?: number;
  className?: string;
  children: ReactNode;
}

/** A card that opens next to something on the dock and stays on screen, whatever its size. */
export function Floating({ name, anchor, edge, gap, className = '', children }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const room = useRoom();

  useLayoutEffect(() => {
    const element = box.current!;
    const measure = () => setSize((s) => (s?.width === element.offsetWidth && s.height === element.offsetHeight ? s
      : { width: element.offsetWidth, height: element.offsetHeight }));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const at = size && placeNear(anchor, size, edge, room, gap);
  useArea(name, at && expand({ ...at, ...size }, SHADOW));

  const above = !at || at.y < anchor.y;
  return (
    <motion.div ref={box} className={`floating card ${className}`}
      style={{
        left: at?.x ?? 0, top: at?.y ?? 0, // not "visibility: hidden" until measured: a hidden field cannot take the keyboard
        transformOrigin: at ? `${anchor.x + anchor.width / 2 - at.x}px ${above ? '100%' : '0%'}` : undefined,
      }}
      initial={{ opacity: 0, scale: 0.9, y: above ? 8 : -8 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.1 } }}
      transition={{ type: 'spring', stiffness: 560, damping: 36, opacity: { duration: 0.1 } }}>
      {children}
    </motion.div>
  );
}
