// The CURSE-X logo: two blades crossed in a ring like a gun sight, and the name. Drawn as shapes, so it is sharp at any size,
// and measured in the pixels of the frames it stands in, which are 88 high (see frames.ts).
import { useId, type CSSProperties } from 'react';
import { drawnScale, type Ends, type Theme } from '../theme/theme';

/** Where the emblem starts in each frame, and how much of the space in front of the icons it needs with and without the name. */
const START: Partial<Record<Ends, number>> = { arrow: 56, lens: 37, core: 48, beat: 105, crown: 59 };
const EMBLEM = 54, WHOLE = 170;

const blades = `M48 66 170 122 184 126 205 137 238 190 255 205 253 214 268 215 285 243 303 214 318 213 316 203 330 200 368 152 366 141 400 128 526 54
  418 190 404 193 398 212 366 243 366 250 355 249 330 283 360 318 358 326 372 330 405 372 455 420 452 428 516 496 375 425 372 414 357 410 312 352 298 348
  285 322 262 352 264 358 250 362 253 374 205 428 190 431 186 440 55 507 135 392 146 388 148 376 206 320 205 312 214 310 238 283 211 254 214 249 203 249
  170 210 172 203 160 204Z`;
/** A quarter of the ring, cut off along the blades, with a notch in its middle. */
const arc = 'M142 88A248 248 0 0 1 279 35L279 74A209 209 0 0 0 180 108ZM291 35A248 248 0 0 1 428 88L391 107A209 209 0 0 0 291 74ZM282 49H288V67H282Z';

const word = [
  'M652 215 678 192H822L798 233H712L700 245V325L712 335H800L826 376H680L652 350Z',
  'M836 192H886V325L897 335H953L964 325V192H1015V350L988 376H865L836 350Z',
  'M1041 192H1185L1213 215V295L1186 318 1200 344 1245 416 1172 378 1135 318H1090V376H1041ZM1090 233V288L1104 280H1155L1165 270V243L1155 233Z',
  'M1237 215 1262 192H1407L1382 233H1295L1285 243V255L1295 264H1380L1405 288V350L1378 376H1237V365L1256 335H1345L1356 325V313L1345 303H1262L1237 280Z',
  'M1427 192H1600L1573 233H1477V264H1575L1551 303H1477V335H1592V376H1427Z',
];
const red = 'M1609 266H1698V305H1609ZM1700 192H1760L1806 250 1852 192H1912L1838 284 1912 376H1850L1806 320 1760 376H1700L1775 284Z';

/** "launch" changes each time an app is started. */
export function CurseX({ theme, height, launch }: { theme: Theme; height: number; launch?: number }) {
  const id = useId(), k = height / 88, start = START[theme.ends] ?? Math.max(16, theme.padX * 0.6);
  const room = (theme.logoRoom + theme.padX) / drawnScale(theme) - start - 8;
  if (room < EMBLEM) return null;

  const named = room >= WHOLE, box: CSSProperties = { left: (start - 4) * k, top: 10 * k, width: (named ? 178 : 62) * k, height: 68 * k };
  const live = !!launch && theme.portal > 0;
  return (
    <svg className="cursex" viewBox={`-4 -34 ${named ? 178 : 62} 68`} style={box}>
      <defs>
        <linearGradient id={`${id}red`} x1="0" y1="0" x2="0" y2="1"><stop stopColor="color-mix(in srgb, var(--accent) 82%, #fff)" /><stop offset=".3" stopColor="var(--accent)" /><stop offset="1" stopColor="color-mix(in srgb, var(--accent) 78%, #000)" /></linearGradient>
        <linearGradient id={`${id}white`} gradientUnits="userSpaceOnUse" x1="0" y1="192" x2="0" y2="400"><stop stopColor="#fff" /><stop offset=".45" stopColor="#f1f1f4" /><stop offset=".62" stopColor="#c9c9cf" /><stop offset="1" stopColor="#ececf0" /></linearGradient>
      </defs>
      <g key={launch} data-live={live || undefined} transform="translate(27 0)">
        <g className="cursex-ring" fill={`url(#${id}red)`}>
          {[0, 90, 180, 270].map((turn) => <path key={turn} d={arc} transform={`rotate(${turn}) scale(.1066) translate(-285 -283)`} />)}
        </g>
        <path className="cursex-blades" d={blades} fill={`url(#${id}red)`} transform="scale(.1066) translate(-287 -283)" />
      </g>
      {named && (
        <g transform="translate(63 1.4) scale(.082 .0895) translate(-652 -284)">
          <g fill={`url(#${id}white)`}>{word.map((d) => <path key={d} d={d} fillRule="evenodd" />)}</g>
          <path d={red} fill={`url(#${id}red)`} />
        </g>
      )}
    </svg>
  );
}
