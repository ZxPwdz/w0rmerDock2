import type { HoverLight } from '../theme/theme';
import './light.css';

/** Lights up around an icon while the mouse is over it. Costs nothing until then. */
export const Light = ({ kind }: { kind: HoverLight }) => (kind === 'none' ? null : <i className={`light light-${kind}`} />);
