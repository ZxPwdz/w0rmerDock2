import { useStore } from '../model/store';
import { Toggle } from '../studio/Controls';
import type { Chooser } from './bars';
import { choicesOf, decide } from './choice';
import { useListed } from './listed';

/** Which programs show on a bar, as a list of switches for Style Studio. */
export function Programs({ bar }: { bar: Chooser }) {
  const open = useListed(), filter = useStore(() => bar.filter()), { now, before } = choicesOf(filter, open);
  return (
    <>
      {[...now, ...before].map(({ id, name, picture, show }) => (
        <Toggle key={id} label={<>{picture && <img src={picture} alt="" draggable={false} />}{name}</>} hint={picture ? undefined : 'Not open right now'} value={show}
          onChange={(on) => bar.save({ apps: decide(bar.filter(), { id, name }, on) })} />
      ))}
      <Toggle label="All others" value={filter.others} onChange={(others) => bar.save({ others })} />
    </>
  );
}
