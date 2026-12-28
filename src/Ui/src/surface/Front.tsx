// What a look puts on the bar itself, in front of the drawing: its name tag and its logo. The parent is at the bar's top
// left corner and moves along with it.
import type { CSSProperties } from 'react';
import { scaleOf } from '../dock/layout';
import type { Theme } from '../theme/theme';
import { CurseX } from './CurseX';
import { Shade } from './Shade';
import './surface.css';

/** Space between the end of the bar, the logo and the first icon. */
const BESIDE = { left: 27, right: 18 };

/** "launch" changes each time an app is started. */
export function Front({ theme, size, height, launch }: { theme: Theme; size: number; height: number; launch?: number }) {
  if (theme.skin) return null;
  const k = scaleOf(size), room = theme.logoRoom + theme.padX - BESIDE.left - BESIDE.right;
  const box: CSSProperties = { left: BESIDE.left * k, width: room * k, top: 0, height };
  return (
    <>
      {theme.tag && <div className="tag" style={{ left: 30 * k, scale: k }}>{theme.tag}</div>}
      {theme.logo === '@shadegpt' ? <Shade theme={theme} height={height} launch={launch} />
        : theme.logo === '@curse-x' ? <CurseX theme={theme} height={height} launch={launch} />
        : theme.logo && room >= 16 && <div className="logo" style={box}><Logo theme={theme} /></div>}
    </>
  );
}

const Logo = ({ theme: { logo, id } }: { theme: Theme }) =>
  logo === '@cursex' ? <Cursex /> : <img src={`themes/${id}/${encodeURIComponent(logo)}`} alt="" draggable={false} />;

/** The CurseX lettering, drawn as shapes so that it is sharp at any size. */
const Cursex = () => (
  <svg viewBox="-3 -8 102 30" fill="currentColor" fillRule="evenodd">
    <g transform="skewX(-13) translate(3 0)">
      <path d="M13 0H2.4L0 2.4v7.2L2.4 12H13l0-3H3.6L3 8.4V3.6L3.6 3H13z" />
      <path transform="translate(15.6)" d="M0 0v9.6L2.4 12h8.2L13 9.6V0h-3v8.4l-.6.6H3.6L3 8.4V0z" />
      <path transform="translate(31.2)" d="M0 12V0h10.6L13 2.4v3L11.2 7.6 13 12H9.7L8.2 8H3v4zM3 3v2.2h6.4l.6-.6v-1L9.4 3z" />
      <path transform="translate(46.8)" d="M13 0H2.4L0 2.4V5l2.4 2.4h7l.6.5v.6l-.6.5H0v3h10.6L13 9.6V7l-2.4-2.4h-7L3 4.1v-.6L3.6 3H13z" />
      <path transform="translate(62.4)" d="M13 0H2.4L0 2.4v7.2L2.4 12H13V9H3.6L3 8.4v-1h8.6V4.6H3v-1L3.6 3H13z" />
      <path transform="translate(77.4)" d="M0 0h4.3l3 3.6L18.6-8 9.9 6.6 14.4 12h-4.5L7.3 8.9-3.6 21 5 5.9z" />
    </g>
  </svg>
);
