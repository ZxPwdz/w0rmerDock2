import type { Divider } from '../theme/theme';
import './divider.css';

/** What stands between two groups of icons. It is part of the bar: it stands still, whatever the mouse does. */
export const DividerMark = ({ kind }: { kind: Divider }) => (
  <div className={`divider divider-${kind}`}>
    {kind === 'dots' ? <><i /><i /><i /></> : kind === 'slashes' ? <><i /><i /></> : kind !== 'space' && <i />}
  </div>
);
