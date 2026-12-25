// The ShadeGPT logo: a hooded face with a speech bubble for a mouth, and its lettering. Drawn as shapes, so it is sharp at any
// size, and measured in the same pixels as the spear it stands on (see spear.ts): 97.5, 55.5 is the bar's upper left corner.
import { useId, type CSSProperties } from 'react';
import { EMBLEM_ROOM, LETTERING_ROOM, type Theme } from '../theme/theme';

const BAR = { x: 97.5, y: 55.5, height: 109 }, BOX = { x: 130, y: 8, width: 486, height: 190 };

/** Left end, right end, middle and thickness of the streaks beside the hood. */
const streaks = [
  [153, 178, 38.2, 4.6], [177, 186, 39.4, 1.4], [162.5, 190, 45.8, 3.6], [142, 186, 50.7, 5.2], [162, 182, 58.4, 3], [154, 180, 62, 4], [139, 176, 71, 5.6], [152.5, 170, 82, 4], [138, 166, 90.7, 4.4],
  [264, 288, 37.4, 3.8], [258, 291, 41.2, 4.2], [257, 278, 45, 3.8], [262, 302, 53.6, 5.2], [268, 287, 64.2, 4.4], [272, 308, 73.2, 5.2], [280, 292.5, 84.4, 2.8], [282, 300, 86.4, 2.2],
];
/** And of the lines that trail off behind the lettering. */
const trails = [[577, 592, 91], [570, 611, 103.6], [561, 588, 112.8], [593.5, 605.5, 112.8], [561, 578, 121.3]];

const hood = 'M223.5 19C213 22 199 29 189 39.5C179 50 171 66 164 82C158 95 152 101 152 110C152 121 157 128 166 137C177 147 192 153 204 166C212 175 218 184 223.5 191.5C229 184 235 175 243 166C255 153 270 147 281 137C290 128 295 121 295 110C295 101 289 95 283 82C276 66 268 50 258 39.5C248 29 234 22 223.5 19Z';
const eye = 'M193 91.5C200 98.5 208 103.5 217.5 108.7C211 110.6 204.5 109.8 200 105.6C196.2 101.8 194.2 97 193 91.5Z';

/** "theme" decides how much of it there is room for. */
export function Shade({ theme, height, launch }: { theme: Theme; height: number; launch?: number }) {
  const id = useId(), paint = (name: string) => `url(#${id}${name})`;
  if (theme.logoRoom < EMBLEM_ROOM) return null;

  const k = height / BAR.height, lettering = theme.logoRoom >= LETTERING_ROOM;
  const at: CSSProperties = { left: (BOX.x - BAR.x) * k, top: (BOX.y - BAR.y) * k, width: BOX.width * k, height: BOX.height * k };
  const shades = (name: string, stops: [offset: number, colour: string, opacity?: number][], line: { x1?: number; y1?: number; x2?: number; y2?: number } = {}) => (
    <linearGradient id={id + name} x1="0" y1="0" x2="0" y2="1" {...line} {...('x1' in line && { gradientUnits: 'userSpaceOnUse' })}>
      {stops.map(([offset, colour, opacity]) => <stop key={offset} offset={offset} stopColor={colour} stopOpacity={opacity} />)}
    </linearGradient>
  );
  const mirrored = (middle: number) => `matrix(-1 0 0 1 ${2 * middle} 0)`;

  const word = (dy: number, first: string, second: string, stroke = 1) => (
    <g transform={`translate(0 ${132.4 + dy}) skewX(-14)`} strokeWidth={stroke}>
      <text x="307" textLength="152" lengthAdjust="spacingAndGlyphs" fill={first} stroke={first}>Shade</text>
      <text x="458.4" textLength="100.6" lengthAdjust="spacingAndGlyphs" fill={second} stroke={second}>GPT</text>
    </g>
  );

 const eyes: CSSProperties = { left: (185 - BAR.x) * k, top: (91 - BAR.y) * k, width: 78 * k, height: 24 * k };

  return (
    <>
    <svg className="shade" viewBox={`${BOX.x} ${BOX.y} ${BOX.width} ${BOX.height}`} style={at}>
      <defs>
        {shades('streak', [[0, '#ffa097'], [0.28, '#f2302a'], [1, '#c20808']])}
        {shades('line', [[0, '#e2566a'], [0.3, '#ea2f38'], [0.62, '#d9161a'], [1, '#9c0d10']], { x1: 0, y1: 19, x2: 0, y2: 192 })}
        {shades('cloth', [[0, '#17171a'], [0.35, '#0a0a0b'], [1, '#040405']], { x1: 0, y1: 20, x2: 0, y2: 150 })}
        {shades('steelLeft', [[0, '#25282c'], [0.5, '#5d6267'], [1, '#a3a9ae']], { x1: 189, y1: 76, x2: 224, y2: 36 })}
        {shades('steelRight', [[0, '#777c81'], [1, '#35383c']], { x1: 226, y1: 34, x2: 254, y2: 70 })}
        {shades('blade', [[0, '#5e0b20'], [0.4, '#c81a42'], [0.72, '#ff2450'], [1, '#ff9aae']], { x1: 196, y1: 50, x2: 171, y2: 94 })}
        {shades('rim', [[0, '#ff6a66'], [0.18, '#ef2027'], [1, '#a5161c']], { x1: 164, y1: 0, x2: 224, y2: 0 })}
        {shades('fold', [[0, '#d8101c'], [0.4, '#ff1512'], [1, '#f30a10']], { x1: 226, y1: 34, x2: 270, y2: 84 })}
        {shades('band', [[0, '#ff2a1e'], [0.5, '#ff0f0c'], [0.8, '#e80a10'], [1, '#c80c14']], { x1: 224, y1: 56, x2: 282, y2: 112 })}
        {shades('shine', [[0, '#ffffff', 0], [0.25, '#ffffff', 0.95], [0.6, '#ffb6bf'], [1, '#ff5a70']], { x1: 232, y1: 36, x2: 274, y2: 86 })}
        {shades('edge', [[0, '#ffffff', 0], [0.4, '#ffffff', 0.95], [0.8, '#ffe2e2', 0.85], [1, '#ff8080', 0]], { x1: 0, y1: 82, x2: 0, y2: 122 })}
        {shades('collar', [[0, '#3a3d42', 0.2], [0.24, '#a4a7aa'], [0.6, '#6b6e72'], [0.86, '#4c3a3e'], [1, '#6e2028']], { x1: 0, y1: 114, x2: 0, y2: 176 })}
        {shades('cheek', [[0, '#3c0a0f'], [0.5, '#7c141b'], [1, '#3c0a0f']])}
        {shades('bubble', [[0, '#ff4a44'], [0.35, '#fd1512'], [1, '#c60505']])}
        {shades('trail', [[0, '#c01010', 0.35], [0.4, '#ee2020'], [1, '#d81414', 0.75]], { x1: 560, y1: 0, x2: 612, y2: 0 })}
        {shades('faint', [[0, '#7a1218', 0], [0.3, '#7a1218', 0.6], [0.8, '#7a1218', 0.45], [1, '#7a1218', 0]], { x1: 312, y1: 0, x2: 606, y2: 0 })}
        {shades('letters', [[0, '#f8f8f9'], [0.5, '#d9d9db'], [1, '#a9a9ad']], { x1: 0, y1: -44, x2: 0, y2: 0 })}
        {shades('redLetters', [[0, '#ff3a30'], [0.35, '#fc0f0c'], [1, '#c00303']], { x1: 0, y1: -42, x2: 0, y2: 0 })}
        <radialGradient id={`${id}face`} gradientUnits="userSpaceOnUse" cx="224" cy="80" r="40"><stop stopColor="#242426" /><stop offset="1" stopColor="#050506" /></radialGradient>
        <radialGradient id={`${id}gleam`} gradientUnits="userSpaceOnUse" cx="224" cy="120" r="17" gradientTransform="matrix(1 0 0 .42 0 69.6)"><stop stopColor="#fff" stopOpacity=".72" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
        <filter id={`${id}soft`} x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="2.2" /></filter>
        <filter id={`${id}wide`} x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="5" /></filter>
      </defs>

      {lettering && (
        <g>
          <path d="M312 78.5H606M300 92.6H308" stroke={paint('faint')} strokeWidth="1" />
          {trails.map(([from, to, y]) => <path key={`${from} ${y}`} d={`M${from} ${y}H${to}`} stroke={paint('trail')} strokeWidth="1.7" />)}
          <g className="shade-word" strokeLinejoin="round">
            {word(0.3, '#26262a', '#26262a', 8)}
            {word(0.3, '#060607', '#060607', 6.2)}
            {word(0.9, '#707075', '#6d0303')}
            {word(-0.8, '#ffffff', '#ff9a90')}
            {word(0, paint('letters'), paint('redLetters'))}
          </g>
        </g>
      )}

      <g fill={paint('streak')}>{streaks.map(([from, to, y, thick]) => <rect key={`${from} ${y}`} x={from} y={y - thick / 2} width={to - from} height={thick} rx=".9" />)}</g>
      <path d={hood} fill="none" stroke="#ff1010" strokeWidth="5" opacity=".42" filter={paint('soft')} />
      <path d={hood} fill={paint('cloth')} stroke={paint('line')} strokeWidth="2.8" strokeLinejoin="round" />

      {/* the cloth: steel on the left, red on the right */}
      <path fill={paint('steelLeft')} d="M224.5 32C214 34.5 206 38.5 197 50C203 45 210 41.5 217.5 40C210 45.5 205 51 200.5 57.5C206 54.5 211 53 216.5 53C208 57.5 199 63.5 192.5 72.5C199 67 207 63 214.5 62.5C205 66.5 197 71 190 78C201 71.5 212 67 224.5 64.5Z" />
      <path fill={paint('steelRight')} d="M224.5 32C234 36 243 44 249 53C254 60 257 66 259 73C248 64 237 58 224.5 53.5Z" />
      <path fill="none" stroke="#d3d7da" strokeWidth="1.3" strokeLinecap="round" opacity=".85" d="M224 32.4C215 34.6 208 38 202.5 43.5" />
      <path fill={paint('blade')} d="M194 48.5C182 60 175 75 168.5 94L173.5 90.5C180 84.5 190 75.5 198 64C190.5 67.5 184.5 72.5 180.5 77.5C184 67.5 188.5 58.5 194 48.5Z" />
      <path fill={paint('fold')} d="M225 32.5C243 37 256 49 264 64C268.5 73 272 81 274.5 88C270.5 84 267 81 264 79.5C261 75.5 259 73 257.5 71.5C254 65 249 59.5 243 54.5C239.5 50 235.5 46.5 231.5 43.5C236.5 45 241 47 245 49.8C241 43.5 234 37 225 32.5Z" />
      <path fill={paint('shine')} d="M230 34.4C250 42 263 58 269 74C271.5 80.5 273.3 84.5 274.7 88.4C269.6 80 265.4 70.6 260.4 62C253.4 50 244 40.6 230 34.4Z" />

      {/* the face, and the rim of the hood around it */}
      <path fill={paint('face')} d="M224.5 65C207 72 190 83 177 94.5C172 98.5 168 103 167.5 108C167.3 113 171.5 119.5 178 126C190 137 205 150 213 160C217 165 221 170 223.5 176C226 170 230 165 234 160C242 150 258 137 270 126C277 119 280.3 113 280.3 109C280 103 275 98 268 91.5C254 79 240 70.5 224.5 65Z" />
      <path fill={paint('rim')} d="M224.5 63.5C205 70 184 82 171.5 94C165.5 99.5 163 104 163.2 108.5C163.6 114 170 121 178 126C171.5 119.5 167.3 113 167.5 108C168 103 172 98.5 177 94.5C190 83.5 207 73 224.5 66.5Z" />
      <path fill={paint('band')} d="M224.5 53C238 58 252 66 264.5 79.5C274 88 283 98 283 108.5C283 115 279 120 273 126C278 118 280.3 113 280.3 109C280 103 275 98 268 91.5C254 79 240 70.5 224.5 64.5Z" />
      <path fill="none" stroke={paint('edge')} strokeWidth="1.7" strokeLinecap="round" d="M178 85C169.4 93.4 163.9 101 163.8 108.5C164 112.6 166.4 116.6 170 120" />
      <path fill="none" stroke={paint('edge')} strokeWidth="1.7" strokeLinecap="round" d="M264 79.6C274 88.6 282.2 98.4 282.4 108.5C282.2 113 280 117 277 120.4" />
      {[undefined, mirrored(222.8)].map((transform, i) => (
        <path key={i} transform={transform} fill={paint('collar')} d="M161 114C163 123 168 129.5 177 136.5C190 146 205 156 213 165C216 168.5 218 172 220 176C220.3 172 220 168 219 165.5C212 158 201 149 190 141C178 132.5 167 125 161 114Z" />
      ))}

      {[undefined, mirrored(224)].map((transform, i) => (
        <g key={i} transform={transform}>
          <path fill={paint('cheek')} d="M182.5 98C179 104 178.5 110 181 115.5C183 120 186.5 123 190.5 125C187 119.5 184 113.5 183.2 107.5C182.9 104 182.6 101 182.5 98Z" />
          <path fill="#292c33" d="M186.5 101C185.8 108 187 114.5 190.5 120.5C189 114 188.2 107 186.5 101Z" />
          <path d={eye} fill="#ff1010" stroke="#ff1010" strokeWidth="5" opacity=".62" filter={paint('wide')} />
          <path d={eye} fill="#ff1414" stroke="#ff1414" strokeWidth="3.4" opacity=".9" filter={paint('soft')} />
          <path d={eye} fill="#e80c0c" stroke="#e80c0c" strokeWidth="1.6" strokeLinejoin="round" />
          <path fill="#fff7f5" d="M194.7 94C201.4 99.9 208.6 104.2 216.6 108.4C210.4 110 204.6 109.3 200.4 105.4C197.2 102.3 195.6 98.4 194.7 94Z" />
        </g>
      ))}

      <path fill={paint('bubble')} d="M209.5 119.5H239C243.2 119.5 246 122.5 246 126.5V136.5C246 140.7 243.2 143.5 239 143.5H232.5C226.5 147.5 221 151.5 216.8 155.5C217.6 151.5 219 147.5 221 143.5H209.5C205.3 143.5 202.5 140.7 202.5 136.5V126.5C202.5 122.5 205.3 119.5 209.5 119.5Z" />
      <path fill={paint('gleam')} d="M209.5 119.5H239C243.2 119.5 246 122.5 246 126.5V130H202.5V126.5C202.5 122.5 205.3 119.5 209.5 119.5Z" />
      {[213, 224.3, 235.6].map((x) => <circle key={x} cx={x} cy="132" r="3.7" fill="#130303" stroke="#8e0606" strokeWidth=".9" />)}
    </svg>
    {launch && theme.portal > 0 && <i key={launch} className="shade-eyes" style={eyes} />}
    </>
  );
}
