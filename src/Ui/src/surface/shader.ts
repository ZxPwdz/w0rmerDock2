// Draws one themed shape: the bar, or a folder panel. Everything a Photoshop skin used to hold is worked out per pixel
// from the look's settings, so it is sharp at any width and can move.
//
// All lengths are pixels of a dock at its normal size; a smaller or larger dock is the same picture, scaled. "d" is the
// distance to the edge of the body: negative inside, positive outside.
// Colours stay in sRGB, because the original skins were blended that way too.
//
// The names in capitals are filled in per look, see "parts" in renderer.ts: a look's program only holds what that look
// uses. One program with everything in it would take a graphics chip six seconds to prepare, and slow down every frame.

import { frameBodies, frameLights, frameShapes } from './frames';
import { spearBody, spearLight, spearShape } from './spear';

export const vertex = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0., 1.); }
`;

export const fragment = (parts: Record<string, number>) => `#version 300 es
${Object.entries(parts).map(([name, value]) => `#define ${name} ${value}`).join('\n')}
${body}`;

const body = `
precision highp float;

uniform vec2 uCanvas;
uniform float uDpr;        // device pixels per pixel of the look
uniform vec4 uBody;        // centre x, y, half width, half height
uniform float uTime;
uniform vec3 uMouse;       // x, y from the centre of the body; z fades in while the mouse is there
uniform vec2 uSpot;        // x of the lamp that follows the icons; y how far it has gone to one
uniform vec2 uPulse;       // x where an icon was clicked, and the seconds since

uniform vec3 uAccent, uAccent2;
uniform float uFlow, uCycle, uHeat;
uniform float uRadius, uShadow;
uniform vec3 uFillTop, uFillBottom;
uniform float uFillOpacity, uFillTint;
uniform float uPatternStrength;
uniform sampler2D uWall;
uniform vec4 uWallAt;      // canvas corner on the wallpaper picture, and the picture's size
uniform float uHasWall, uBend, uFringe;
uniform float uFrame, uFrameTint, uBevel, uBrushed, uRivets;
uniform vec3 uFrameTop, uFrameBottom;
uniform float uLightTop, uLightBottom, uLightSides, uFocus, uSheen;
uniform float uGlow, uGlowStrength, uInnerGlow, uInnerEnds, uBreathe;
uniform float uBrackets;
uniform float uRunner, uScan, uEnergy, uEmbers, uVeils, uElectric, uRain;
uniform float uEnd;        // length of the ends
uniform float uRoom;       // everything to the left of the icons
uniform float uStrips, uGuide, uPulseStrength;

out vec4 result;

const float PI = 3.14159265, TAU = 6.2831853;

/** pow(x, 2.) is undefined for negative x, and some graphics drivers take that literally. */
float sq(float x) { return x * x; }

// ---- noise ----------------------------------------------------------------------------------------------------------

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
vec2 hash2(vec2 p) { float n = hash(p); return vec2(n, hash(p + n + 7.7)); }

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

float clouds(vec2 p, int layers) {
  float sum = 0., size = .5;
  for (int i = 0; i < layers; i++) {
    sum += size * noise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1;
    size *= .5;
  }
  return sum;
}

// ---- painting -------------------------------------------------------------------------------------------------------

vec4 sum = vec4(0.); // what has been painted so far, colour already multiplied by alpha

void paint(vec3 c, float a) { sum = vec4(c * a, a) + sum * (1. - a); }

/** Light adds up on whatever is there, and is still visible where there is nothing. */
void shine(vec3 c, float a) { sum = vec4(sum.rgb + c * a, sum.a + clamp(a, 0., 1.) * (1. - sum.a)); }

// ---- the shape ------------------------------------------------------------------------------------------------------

#if ENDS == 7
${spearShape}
#elif ENDS >= 8
${frameShapes}
#endif

float edge(vec2 p) {
  float r = min(uRadius, min(uBody.z, uBody.w));
#if ENDS == 7
  return spear(p * DRAWN, vec4(0.)) / DRAWN;
#elif ENDS >= 8
  return frame(p * DRAWN) / DRAWN;
#elif SHAPE == 2 // corners cut off at 45 degrees
  p = abs(p) - uBody.zw;
  p = p.y > p.x ? p.yx : p;
  p.y += r;
  if (p.y < 0. && p.y + p.x * -.41421356 < 0.) return p.x;
  if (p.x < p.y) return (p.x + p.y) * .70710678;
  return length(p);
#else
  vec2 q = abs(p) - uBody.zw + r, o = max(q, 0.);
#if SHAPE == 1
  float corner = pow(o.x * o.x * o.x * o.x + o.y * o.y * o.y * o.y, .25);
#else
  float corner = length(o);
#endif
  return corner + min(max(q.x, q.y), 0.) - r;
#endif
}

/** Distance travelled along the outline, clockwise from the top left. */
float outline(vec2 p) {
  vec2 b = uBody.zw, c = clamp(p, -b, b);
  vec4 gap = abs(vec4(p.y + b.y, p.x - b.x, p.y - b.y, p.x + b.x));
  float nearest = min(min(gap.x, gap.y), min(gap.z, gap.w));
  if (nearest == gap.x) return c.x + b.x;
  if (nearest == gap.y) return 2. * b.x + c.y + b.y;
  if (nearest == gap.z) return 2. * b.x + 2. * b.y + b.x - c.x;
  return 4. * b.x + 2. * b.y + b.y - c.y;
}

/** 1 between two depths, with soft one-pixel edges. */
float band(float depth, float from, float to) {
  float soft = .5 / uDpr;
  return smoothstep(from - soft, from + soft, depth) * (1. - smoothstep(to - soft, to + soft, depth));
}

/** 1 where a distance is negative, with a soft one-pixel edge. */
float solidAt(float distance_) { return clamp(.5 - distance_ * uDpr, 0., 1.); }

/** How light gathers in the middle of an edge and dies away at its ends. Measured from the original skins. */
float gather(float t) { float u = 1. - abs(2. * t - 1.); return mix(u, smoothstep(0., 1., u), .75); }

// ---- colour ---------------------------------------------------------------------------------------------------------

vec3 turnHue(vec3 c, float turn) {
  float a = turn * TAU;
  const vec3 grey = vec3(.57735);
  return clamp(c * cos(a) + cross(grey, c) * sin(a) + grey * dot(grey, c) * (1. - cos(a)), 0., 1.);
}

vec3 accentAt(vec2 uv) {
  vec3 c = mix(uAccent, uAccent2, smoothstep(0., 1., uFlow > .5 ? uv.y : uv.x));
#if CYCLE
  c = turnHue(c, uCycle * (uTime * .06 + uv.x * .4));
#endif
  return c;
}

vec3 vivid(vec3 c, float amount) { return mix(vec3(dot(c, vec3(.299, .587, .114))), c, amount); }

// ---- materials ------------------------------------------------------------------------------------------------------

float streaks(vec2 p) {
  return noise(vec2(p.x * .018, p.y * 1.7)) * .5 + noise(vec2(p.x * .06 + 7., p.y * 3.3)) * .3
       + noise(vec2(p.x * .4, p.y * 2.6)) * .2 - .5;
}

/** Carbon fibre, woven two over, two under. */
vec3 weave(vec2 p, vec2 uv) {
  const float tow = 5.;
  vec2 cell = floor(p / tow), f = fract(p / tow);
  float k = mod(cell.x + cell.y, 4.);
  bool upright = k < 2.;
  float along = (mod(k, 2.) + (upright ? f.y : f.x)) * .5, across = upright ? f.x : f.y;
  float round = sqrt(max(0., 1. - sq(2. * across - 1.) * .9));
  float dip = .35 + .65 * sin(PI * along);
  float fibre = .9 + .1 * sin(across * TAU * 3.);
  float lit = upright ? 1.15 - .75 * along : .5 + .25 * along; // the two directions catch the light differently
  vec2 fromMouse = p - uMouse.xy;
  float glint = exp(-dot(fromMouse, fromMouse) / 26000.) * uMouse.z * uSheen;
  return vec3(round * dip * fibre * lit) * (mix(1.25, .6, uv.y) + glint * 1.6);
}

vec3 wallpaper(vec2 at) { return texture(uWall, (at + uWallAt.xy) / uWallAt.zw).rgb; }

/** Refracts the wallpaper: flat in the middle, bending like the rim of a lens. */
vec3 glass(vec2 at, vec2 normal, float d) {
  float rim = clamp(1. + d / min(26., uBody.w * .6), 0., 1.);
  vec2 shift = -normal * (1. - sqrt(1. - rim * rim)) * uBend;
  vec3 c = vec3(wallpaper(at + shift * (1. + uFringe)).r, wallpaper(at + shift).g, wallpaper(at + shift * (1. - uFringe)).b);
  return vivid(c, 1.25) * 1.06;
}

#if PATTERN
float patternAt(vec2 p, out float cell) {
  cell = 0.;
  float px = 1. / uDpr;
#if PATTERN == 1 // grid
  vec2 small = abs(fract(p / 12. + .5) - .5) * 12., big = abs(fract(p / 60. + .5) - .5) * 60.;
  float line = 1. - smoothstep(0., px, min(small.x, small.y) - .1);
  return max(line * .45, 1. - smoothstep(0., px, min(big.x, big.y) - .2));
#elif PATTERN == 2 // hexagons
  const vec2 step_ = vec2(1.7320508, 1.);
  vec2 q = p / 15.;
  vec2 a = mod(q, step_) - step_ * .5, b = mod(q - step_ * .5, step_) - step_ * .5;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  cell = hash(floor((q - g) * 4. + .5) * .13);
  vec2 h = abs(g);
  return 1. - smoothstep(.25, .25 + px * 1.2, (.5 - max(dot(h, vec2(.8660254, .5)), h.y)) * 15.);
#elif PATTERN == 3 // slanted lines
  return 1. - smoothstep(.2, .2 + px, abs(fract((p.x + p.y) / 8.) - .5) * 5.6);
#elif PATTERN == 4 // dots
  return 1. - smoothstep(.7, .7 + px, length((fract(p / 8.) - .5) * 8.));
#else // the rows of an old screen
  return mix(.5, .5 + .5 * cos(p.y * TAU / 3.), smoothstep(1.9, 2.8, 3. * uDpr)) * (1. - .55 * sq(p.y / uBody.w));
#endif
}
#endif

// ---- the ends -------------------------------------------------------------------------------------------------------

/** The two ends were designed 113 by 36 pixels large (the height from the middle) and are stretched to fit. */
vec2 onEnd(vec2 p) { return vec2((uBody.z - abs(p.x)) * 113. / uEnd, p.y * 36. / uBody.w); }

#if ENDS >= 1 && ENDS <= 4
/** Distance to the edge of the metal at the ends of the bar, negative on it. */
float metalAt(vec2 p) {
  vec2 u = onEnd(p);
#if ENDS == 1 // armour: one large plate, turned upside down on the right
  if (p.x > 0.) u.y = -u.y;
  float large = max(max(u.y - 4., (u.x + u.y - 86.) * .707), (u.x - 1.58 * u.y - 148.) * .535);
  return min(large, (u.x + u.y - 29.) * .707);
#elif ENDS == 2 // steel: a plate above and one below, with a window between them
  float above = min(max(u.y + 12., (u.x + 1.226 * u.y - 45.3) * .632), max(u.y + 28., (u.x + u.y - 70.) * .707));
  float below = min(max(18. - u.y, (u.x - u.y - 52.) * .707), max(11. - u.y, (u.x - 1.28 * u.y + 9.) * .616));
  return min(min(above, (u.x + 1.46 * u.y - .5) * .565), below);
#elif ENDS == 3 // blade: a heavy frame around a pointed window
  float window = max(max(-26.5 - u.y, u.y - 21.), (20. + .943 * abs(u.y) - u.x) * .727);
  float until = u.y < 0. ? (u.x + 1.4 * (u.y + 26.5) - 107.) * .58 : (u.x - 1.14 * (u.y - 21.) - 104.) * .66;
  return max(-window, until);
#else // casing: everything around a screen
  float k = uEnd / 113.;
  vec2 q = abs(p - vec2(5. * k, 0.)) - vec2(uBody.z - 35. * k, uBody.w - 6.) + 10.;
  return 10. - length(max(q, 0.)) - min(max(q.x, q.y), 0.);
#endif
}
#endif

/** Small drawings beside the icons: how bright this spot is. "q" is measured from their middle. */
float markAt(int kind, vec2 q) {
  if (kind == 1) { // three slashes that light up one after the other
    float slant = q.x + q.y * .62, n = clamp(floor(slant / 9. + .5), -1., 1.);
    float s = max(abs(slant - n * 9.) - 1.7, abs(q.y) - 5.6);
    float lit = .72 + .28 * cos(uTime * 2.6 - n * 1.1);
    return lit * (solidAt(s) + .35 * exp(-max(s, 0.) / 3.5));
  }
  if (kind == 2) { // nine lights
    vec2 n = clamp(floor(q / 6. + .5), -1., 1.), r = abs(q - n * 6.);
    float lit = .4 + .6 * step(.45, hash(n + 5. + floor(uTime * 1.5 + hash(n + 2.) * 4.)));
    float s = max(r.x, r.y) - 1.5;
    return lit * (solidAt(s) + .25 * exp(-max(s, 0.) / 2.5));
  }
  if (kind == 3) { // a prompt with its cursor
    vec2 a = vec2(q.x + 9., abs(q.y)), b = vec2(7.5, -5.);
    a.y -= 5.;
    float s = length(a - b * clamp(dot(a, b) / dot(b, b), 0., 1.)) - .9;
    if (fract(uTime * .8) < .6) s = min(s, max(abs(q.x - 6.) - 4.5, abs(q.y - 5.4) - .9));
    return solidAt(s) + .35 * exp(-max(s, 0.) / 3.);
  }
  float n = clamp(floor(q.x / 7. + .5), -2., 2.); // a level meter
  float s = max(abs(q.x - n * 7.) - 2.4, abs(q.y) - 2.8), level = 1.8 * noise(vec2(uTime * 1.3, 4.)) + .8 * noise(vec2(uTime * 5., 9.));
  return (.25 + .75 * smoothstep(-.1, .1, level - (n + 2.) * .5)) * (solidAt(s) + .3 * exp(-max(s, 0.) / 3.));
}

// ---- moving things --------------------------------------------------------------------------------------------------

/** Glowing filaments that drift, fold into each other and are drawn to the mouse. */
vec2 plasma(vec2 p) {
  float t = uTime * .11;
  vec2 fromMouse = p - uMouse.xy;
  float pull = exp(-dot(fromMouse, fromMouse) / 7000.) * uMouse.z;
  vec2 q = p * vec2(.0085, .017) - fromMouse * pull * .006;
  vec2 warp = vec2(clouds(q + vec2(t, 0.), 2), clouds(q * 1.2 + vec2(4.7, -t), 2)) * 1.25; // finer layers would not show
  float f = clouds(q * 1.5 + 2.4 * warp + vec2(t * 1.4, -t * .8), 4);
  float threads = pow(1. - abs(2. * f - 1.), 9.);
  float mist = smoothstep(.35, .8, f);
  return vec2(mist, threads * (1. + 2.2 * pull));
}

/** Sparks rising out of the bar. Three layers at different speeds give depth. */
float sparks(vec2 p, float height) {
  float total = 0.;
  for (int i = 0; i < 3; i++) {
    float n = float(i), size = 30. + 13. * n;
    vec2 g = vec2(p.x + 9. * n, p.y + uTime * (15. + 8. * n)) / size, cell = floor(g);
    vec2 r = hash2(cell + 31.7 * n);
    if (r.x < .42) continue;
    vec2 at = cell + vec2(.5 + .3 * sin(uTime * (.5 + r.y) + r.x * 40.), .2 + .6 * r.y);
    float far = length((g - at) * size);
    float flicker = .6 + .4 * sin(uTime * (3. + 5. * r.y) + r.x * 90.);
    total += flicker * (exp(-far * far / (.9 + .5 * n)) + .22 * exp(-far * far / 14.));
  }
  return total * smoothstep(46., 6., height);
}

/** A ribbon of light that sways at each end of the bar: x how bright, y how close to white. */
vec2 veilsAt(vec2 p) {
  float side = p.x < 0. ? 1. : -1., x = uBody.z - abs(p.x), t = uTime * .55 + side;
  float y = p.y * (MATERIAL == 1 ? -1. : ENDS == 3 ? 1. : side) / uBody.w; // falls towards the middle, rises, or one of each
  float upper = .6 - 1.8 * smoothstep(12., 134., x) + .12 * sin(t + x * .031) + .05 * sin(t * 1.7 - x * .06);
  float width = .12 + smoothstep(16., 120., x) * (.62 + .16 * sin(t * .8 + x * .024 + 2.));
  float over = (y - upper) * uBody.w, under = (upper + width - y) * uBody.w;
  float veil = smoothstep(-1., 3., over) * smoothstep(-1., 14., under) * (.3 + .5 * exp(-max(over, 0.) / 12.));
  float lines = (.8 * exp(-abs(over) / 1.2) + .22 * exp(-abs(under) / 1.6)) * (MATERIAL == 1 ? .45 : 1.);
  float glow = .32 * exp(-abs(over) / 8.) + .14 * exp(-abs(over) / 26.) + .1 * exp(-abs(under) / 10.);
  float ends = smoothstep(0., 30., x) * smoothstep(214., 100., x) * smoothstep(0., 70., abs(p.x)); // the two of a short bar never meet
  return vec2(veil + glow + lines, lines) * ends;
}

/** A current that crackles along the lower edge. */
float electricityAt(vec2 p) {
  float t = uTime, beat = floor(t * 7.);
  float busy = mix(noise(vec2(p.x * .012, beat * 3.7)), noise(vec2(p.x * .012, beat * 3.7 + 3.7)), fract(t * 7.));
  busy = smoothstep(.3, .72, busy);
  float total = 0.;
  for (int i = 0; i < 2; i++) {
    float n = float(i) * 31.;
    float path = (noise(vec2(p.x * .035 + n, t * 1.6 + n)) - .5) * 8. + (noise(vec2(p.x * .17 + n, t * 6.)) - .5) * 4.5 * busy;
    float far = abs(p.y - uBody.w + 3.5 - path * (.35 + .65 * busy));
    total += (i == 0 ? 1. : .6 * busy) * (exp(-far / .75) + .4 * exp(-far / 4.));
  }
  return total * (.35 + .9 * busy);
}

/** Columns of falling signs. */
float rainAt(vec2 p) {
  vec2 g = vec2(p.x, p.y + uBody.w) / vec2(8., 10.), id = floor(g), f = fract(g);
  float r = hash(vec2(id.x, 3.)), rows = uBody.w / 5. + 14.;
  float behind = mod(uTime * (2.5 + 4.5 * r) + r * 97., rows) - id.y;
  if (behind < 0.) return 0.;
  float sign_ = floor(uTime * (.6 + r) + hash(id) * 9.) + (behind < 1. ? floor(uTime * 9.) : 0.); // the first keeps changing
  vec2 dot_ = floor(f * vec2(5., 6.));
  float on = step(.46, hash(dot_ + id * 7.3 + sign_)) * step(dot_.x, 3.5) * step(dot_.y, 4.5);
  return on * (exp(-behind * .42) + (behind < 1. ? .8 : 0.));
}

/** A short lamp set into the upper (-1) or lower (1) edge, wider on the outside. */
void lamp(vec2 p, vec3 accent, float x, float width, float side, float strength) {
  float deep = max(3., uFrame * .5), y = p.y * side - uBody.w + deep;
  vec2 q = vec2(abs(p.x - x) - width - clamp(y, -1.9, 1.9), abs(y) - 1.9);
  float s = length(max(q, 0.)) + min(max(q.x, q.y), 0.);
  if (s > 19.) return;
  shine(accent, strength * (.55 * exp(-max(s, 0.) / 3.) + .3 * exp(-max(s, 0.) / 8.)) * smoothstep(19., 7., s));
  paint(mix(accent, vec3(1.), .38 * smoothstep(0., 1.6, -s) + .12), min(strength, 1.) * solidAt(s));
}

// ---------------------------------------------------------------------------------------------------------------------

void main() {
  vec2 at = vec2(gl_FragCoord.x, uCanvas.y * uDpr - gl_FragCoord.y) / uDpr;
  vec2 p = at - uBody.xy;
  if (abs(p.x) > uBody.z + 60.) { result = vec4(0.); return; } // the canvas is wider than the bar
  float d = edge(p);
  float inside = clamp(.5 - d * uDpr, 0., 1.);
  vec2 normal = normalize(vec2(edge(p + vec2(.5, 0)) - edge(p - vec2(.5, 0)), edge(p + vec2(0, .5)) - edge(p - vec2(0, .5))) + 1e-5);
  vec2 uv = clamp(p / (2. * uBody.zw) + .5, 0., 1.);

  float middleX = mix(1., gather(uv.x), uFocus), middleY = mix(1., gather(uv.y), uFocus);
  float flat_ = normal.y * normal.y; // 1 along the top and bottom, 0 along the sides
  float middle = mix(middleY, middleX, flat_);
  float swell = mix(1., .5 - .5 * cos(uTime * TAU / 6.), uBreathe);
  float follow = exp(-sq((p.x - uMouse.x) / 120.)) * uMouse.z * uSheen;
  vec3 accent = accentAt(uv);
  vec3 hot = mix(accent, vec3(1.), uHeat);
  vec2 end = onEnd(p);
#if ENDS >= 1 && ENDS <= 4
  float open_ = smoothstep(88., 120., end.x); // no light runs across the metal
#else
  const float open_ = 1.;
#endif
#if PULSE
  float wave = uPulseStrength * exp(-sq((abs(p.x - uPulse.x) - uPulse.y * 900.) / 30.)) * exp(-uPulse.y * 1.5) * step(0., uPulse.y);
#else
  const float wave = 0.;
#endif
#if ENDS >= 8
  vec2 q = p * DRAWN;
#if ROOM
  float room = uRoom * DRAWN;
#else
  const float room = 41.; // no logo, so the icons stand right behind the left end
#endif
  float far = uBody.z * DRAWN, T = q.y + 44., L = q.x + far, R = q.x - far, D = L - room, W = 2. * far - room;
  vec2 l = vec2(L, T), r = vec2(R, T), m = vec2(D, T);
  cut = inside;
  grain = .84 + .3 * noise(vec2(q.x * .021, 3.)) + .1 * noise(vec2(q.x * .3, q.y * 1.7)) + .5 * follow;
  live = swell * (1. + .8 * follow + 1.3 * wave);
#if RUNNER
  { // light travels along the upper edge one way, and back along the lower one
    float to = (fract(uTime * .11) - .5) * (2. * far + 420.) * (T < 44. ? 1. : -1.);
    live *= 1. - .22 * uRunner + uRunner * (1.1 * spot(q.x, to, 90.) + .4 * spot(q.x, to, 260.));
  }
#endif
#endif

  // ---- around the body ----
#if SHADOW
  {
    float s = max(edge(p - vec2(0., 8.)), 0.);
    paint(vec3(0.), .6 * uShadow * pow(clamp(1. - s / 18., 0., 1.), 2.));
  }
#endif
#if GLOW
  if (d > -1.) {
    // A small halo fades in a straight line, a large one like real light.
    float g = pow(clamp(1. - max(d, 0.) / uGlow, 0., 1.), 1. + 1.2 * clamp((uGlow - 8.) / 24., 0., 1.));
    float reach = mix(middleY * mix(1., .2, uFocus), middleX, flat_);
    paint(accent, min(1., g * uGlowStrength * (swell * (reach + follow * .8) + 1.4 * wave)));
  }
#endif
#if BRACKETS
  {
    vec2 q = abs(p) - uBody.zw - 6.;
    float lengthY = min(uBrackets, uBody.w * .55);
    float bracket = min(length(vec2(q.x - clamp(q.x, -uBrackets, 0.), q.y)), length(vec2(q.x, q.y - clamp(q.y, -lengthY, 0.))));
    shine(accent, .4 * pow(clamp(1. - bracket / 6., 0., 1.), 2.));
    paint(hot, 1. - smoothstep(.9, .9 + 1. / uDpr, bracket));
  }
#endif

  // ---- the body ----
#if FRAME
  float depth = -d, wall_ = uFrame + 1.; // the frame ends in a thin dark line
#else
  float depth = -d, wall_ = 0.;
#endif
  if (inside > 0.) {
    vec3 fill = mix(uFillTop, uFillBottom, uv.y);
    float solid = uFillOpacity;
#if MATERIAL == 1
    vec3 tint = mix(fill, accent, uFillTint);
    if (uHasWall > .5) { fill = mix(glass(at, normal, d + wall_), tint, uFillOpacity); solid = 1.; }
    else { fill = tint; solid = .25 + .6 * uFillOpacity; }
#else
#if MATERIAL == 2
    fill = fill + weave(p, uv) * .24;
#elif MATERIAL == 3
    float sweep = exp(-sq((uv.y - .28) * 3.6)) + .5 * exp(-sq((uv.y - .86) * 6.));
    fill *= .82 + .5 * sweep + .35 * exp(-sq((p.x - uMouse.x) / 200.)) * uMouse.z * uSheen + .34 * streaks(p);
#endif
    fill = mix(fill, accent * (.35 + .65 * dot(fill, vec3(1.))), uFillTint * middleX);
#endif

    vec2 fromMouse = p - uMouse.xy;
    float near = exp(-dot(fromMouse, fromMouse) / 9000.) * uMouse.z;
    float beam = wave;
#if SCAN
    float pass = (fract(uTime * .16) * 1.5 - .25) * 2. - 1.; // a pause between two passes
#if PATTERN == 5 // down the rows of a screen
    float behind = pass * uBody.w - p.y;
    beam += uScan * exp(-behind / 26.) * step(0., behind) * .8;
#else
    float behind = pass * uBody.z - p.x;
    beam += uScan * (exp(-behind * behind / 90.) + .45 * exp(-behind / 90.) * step(0., behind));
#endif
#endif

#if PATTERN
    float cell;
    float lines = patternAt(p, cell);
    fill += accent * lines * uPatternStrength * (.22 + .5 * middleX + 1.1 * near * uSheen + 1.4 * beam);
#if PATTERN == 2
    fill += accent * uPatternStrength * .8 * (pow(cell, 5.) * (.25 + beam) + .5 * step(.4, cell) * near * uSheen);
#endif
#endif
#if RAIN
    fill += accent * uRain * rainAt(p) * (.75 + beam) * mix(.25, 1., smoothstep(uEnd * .6, uEnd, uBody.z - abs(p.x)));
#endif
#if PLASMA
    vec2 e = plasma(p);
    fill += uEnergy * (accent * e.x * .42 + mix(accent, vec3(1.), .25) * e.y * .95 + vec3(1.) * pow(e.y, 3.) * .6);
#endif
#if VEILS
    vec2 veil = veilsAt(p);
    fill += uVeils * (accent * veil.x * .8 + mix(accent, vec3(1.), .5) * veil.y * (.3 + .9 * uHeat));
#endif
    fill += accent * beam * .16;

    float into = depth - wall_;
#if INNER
    fill += accent * uInnerGlow * swell * mix(.3 + .7 * middle, middle, uFocus) * mix(1., 1. - flat_, uInnerEnds)
          * mix(.8 * exp(-max(into, 0.) / 3.) + .45 * exp(-max(into, 0.) / 14.), clamp(1. - into / 12., 0., 1.), uInnerEnds);
#endif
#if ENDS == 4 // a screen is darker towards its edge
    fill *= mix(.3, 1., smoothstep(0., 15., metalAt(p)));
#endif
    paint(fill, solid * inside);

#if MATERIAL == 1
    {
      // Glass catches the light along its rim: strongest top left, answered bottom right.
      vec2 light = normalize(vec2(-.45 + follow * .6, -1.));
      float facing = dot(normal, light), rim = clamp(1. - into / 22., 0., 1.);
      float line = band(into, .2, 1.5);
      shine(vec3(1.), inside * line * (.85 * pow(max(facing, 0.), 3.) + .55 * pow(max(-facing, 0.), 4.) + .1 + .5 * follow));
      shine(vec3(1.), inside * rim * rim * rim * (.17 * max(facing, 0.) + .1 * max(-facing, 0.)));
      shine(vec3(1.), inside * .05 * smoothstep(.55, 0., uv.y));
    }
#endif

    // ---- frame ----
#if FRAME
    {
      float in_ = clamp(depth / uFrame, 0., 1.);
      vec3 frame = mix(uFrameTop, uFrameBottom, uv.y);
#if BRUSHED
      {
        vec2 grain = abs(normal.x) > .7 ? p.yx : p;
        float glint = exp(-sq((p.x - uMouse.x) / 160.)) * uMouse.z * uSheen;
        frame *= 1. + uBrushed * (.75 * streaks(grain * vec2(1., 1.4)) + .35 * sin(uv.x * 9. + 1.) * .5 + glint * .9);
      }
#endif
      frame = mix(frame, accent, uFrameTint * middle * mix(.5 + .5 * in_, 1. - .4 * in_, flat_)); // stronger next to the light
      frame += uBevel * .5 * dot(normal, vec2(-.25, -.97)) * cos(PI * in_) * (.35 + dot(frame, vec3(.6)));
      paint(frame, inside * band(depth, -2., uFrame));
      paint(accent * .12 * middle, inside * band(depth, uFrame, uFrame + 1.) * .8);
    }
#endif

    // ---- metal ends ----
#if ENDS == 7
${spearBody}
#elif ENDS >= 8
${frameBodies}
#elif ENDS >= 1 && ENDS <= 4
    float metal = metalAt(p);
    if (metal < 8.) {
      const vec2 dx = vec2(.5, 0.), dy = vec2(0., .5), above = vec2(-.37, -.93); // where the light comes from
      vec2 slope = normalize(vec2(metalAt(p + dx) - metalAt(p - dx), metalAt(p + dy) - metalAt(p - dy)) + 1e-5);
      vec3 steel = mix(uFrameTop, uFrameBottom, clamp(uv.y + .12 * noise(p * .05), 0., 1.));
#if BRUSHED
      steel *= 1. + uBrushed * (.6 * streaks(p) + .3 * exp(-sq((p.x - uMouse.x) / 120.)) * uMouse.z * uSheen);
#endif
      float bevel = .5 + .8 * dot(steel, vec3(.6));
      steel += bevel * .42 * dot(slope, above) * band(-metal, -1., 1.2) + bevel * .1 * dot(slope, above) * band(-metal, 1.2, 3.);
      steel += bevel * .36 * dot(normal, above) * band(depth, -2., 1.2) + bevel * .1 * dot(normal, above) * band(depth, 1.2, 4.);
      paint(vec3(0.), inside * .7 * sq(clamp(1. - metal / 8., 0., 1.)) * step(0., metal)); // its shadow
      paint(steel, inside * solidAt(metal));
#if ENDS == 1 // vents
      vec2 v = vec2(end.x, p.x > 0. ? -end.y : end.y);
      float lean = v.x + 1.15 * v.y - 30.3, n = clamp(floor(lean / 11.4), 0., 3.), s = max(abs(lean - n * 11.4 - 5.7) - 3.4, abs(v.y + 11.) - 9.5);
      paint(mix(steel * .12, steel * 1.9, band(s, -.9, .4) * step(.2, v.y + 11. + (lean - n * 11.4 - 5.7))), inside * solidAt(s - .4));
#elif ENDS == 3 // light set into the frame
      float tip = p.y < 0. ? (end.x - 3.) * (30. - end.x) : (end.x - 4.) * (86. - end.x - .8 * depth);
      float run = band(depth, 3., 6.6) * smoothstep(0., 14., tip) * smoothstep(3., 4.5, abs(p.y));
      shine(accent, inside * .5 * exp(-abs(depth - 4.8) / 4.) * smoothstep(-160., 40., tip));
      paint(mix(mix(accent, uAccent2, uv.y), vec3(1.), .22 * (1. - smoothstep(0., 2.4, abs(depth - 4.8)))), inside * run);
#elif ENDS == 4 // a grille on the left, a lamp on the right
      if (p.x < 0.) {
        float row = end.y / 5.2, s = max(abs(end.x - 20.) - 10., abs(fract(row) - .5) * 5.2 - 1.5);
        s = max(s, abs(end.y) - 20.8);
        paint(mix(vec3(.012), steel * 1.7, smoothstep(.62, .8, fract(row))), inside * solidAt(s));
      } else {
        float s = max(abs(end.x - 15.) - 5.5, abs(end.y - 3.) - 2.6), socket = max(abs(end.x - 15.) - 5.5, abs(end.y + 11.) - 6.);
        paint(steel * .55, inside * band(-socket, -.6, .8));
        shine(accent, inside * .5 * exp(-max(s, 0.) / 4.));
        paint(mix(accent, vec3(1.), .3), inside * solidAt(s));
      }
#endif
    }
#endif

#if RIVETS
    {
      float in_ = 11. + (ENDS >= 1 && ENDS <= 4 ? 0. : wall_) + (SHAPE == 2 ? uRadius * .28 : 0.); // clear of a cut corner
      vec2 corner = uBody.zw - in_;
      vec2 r = vec2(abs(p.x) - corner.x, abs(p.y) - corner.y), up = normalize(vec2(-.4, -1.)), side = r * sign(p);
      float far = length(r), a = uRivets * inside * (1. - smoothstep(4.6, 5.4, far));
      if (a > 0.) {
        float hex = max(dot(abs(r), vec2(.8660254, .5)), abs(r.y));
        float dome = .34 + .34 * dot(normalize(side + 1e-4), up) * smoothstep(1.5, 5., far);
        vec3 bolt = mix(vec3(dome), vec3(.04), 1. - smoothstep(1.9, 2.6, hex));
        paint(vec3(0.), uRivets * inside * .5 * (1. - smoothstep(5., 7.5, length(r - vec2(0., sign(p.y) * 1.)))));
        paint(bolt, a);
      }
    }
#endif

#if ENDS == 2 // a seam in the body, from the window to the icons
    {
      float seam = (end.x + (p.x > 0. ? -end.y : end.y) - 80.) * .707, there = inside * step(8., metal) * (1. - smoothstep(20., 23., abs(end.y)));
      paint(vec3(0.), there * .75 * band(seam, -1.1, 0.));
      shine(uFrameTop, there * .4 * band(seam, 0., .9));
    }
#endif

    // ---- drawings at the ends ----
#if MARK_LEFT || MARK_RIGHT
    {
      int kind = p.x < 0. ? MARK_LEFT : MARK_RIGHT;
      float x = uEnd * (ENDS == 4 ? .57 : ENDS == 6 ? .28 : .37), y = ENDS == 6 ? -6. : ENDS == 2 ? 3. : 0.;
      vec2 q = vec2(p.x - sign(p.x) * (uBody.z - x), p.y - y);
      if (kind == 4) q.y -= uBody.w * .5;
      if (kind > 0 && abs(q.x) < 34. && abs(q.y) < 24.) {
        float lit = markAt(kind, q);
        shine(mix(accent, vec3(1.), .04), inside * min(lit, 1.));
      }
#if ENDS == 6 && MARK_LEFT == 3 // a terminal is always busy with something
      q = vec2(p.x + uBody.z - uEnd * .7, p.y - uBody.w * .6);
      if (abs(q.x) < 26. && abs(q.y) < 12.) shine(accent, inside * .8 * markAt(4, q));
#endif
    }
#endif
  }

  // ---- light along the edges ----
#if ENDS == 7
${spearLight}
#elif ENDS >= 8
${frameLights}
#else
  float up = max(-normal.y, 0.), down = max(normal.y, 0.);
  float edgeLight = uLightTop * up * up + uLightBottom * down * down;
  shine(hot, inside * band(depth, -2., 1.15) * min(1.4, open_ * edgeLight * (middleX + follow * 1.4)));
#if FRAME
  float sideDepth = uFrame;
#else
  const float sideDepth = -2.;
#endif
  shine(hot, inside * band(depth, sideDepth, max(sideDepth, 0.) + 1.15) * open_ * uLightSides * normal.x * normal.x * middleY);
#endif
#if PULSE && ENDS < 7
  shine(hot, inside * band(depth, -2., 1.8) * open_ * flat_ * min(wave, 1.));
#endif
#if SCAN && PATTERN != 5
  { // where the beam crosses the edge it flares up
    float pass = (fract(uTime * .16) * 1.5 - .25) * 2. - 1., off = pass * uBody.z - p.x;
    float flare = uScan * exp(-off * off / 14.) * step(abs(pass), 1.);
    float away = abs(abs(p.y) - uBody.w);
    shine(hot, flare * (.9 * exp(-away / 3.5) * smoothstep(11.5, 5., away) + (inside > 0. ? .4 : 0.)));
  }
#endif

  // ---- corners that shine ----
#if ENDS == 5 || ENDS == 6
  {
    bool left = p.x < 0., upper = p.y < 0.;
    float cut = min(uRadius, uBody.w), side = uBody.z - abs(p.x), straight = uBody.w - cut - abs(p.y); // positive between the cut corners
#if ENDS == 5 // broad light that runs on along the bar, from each corner a different way
    float along = uEnd * (upper ? (left ? .05 : .62) : (left ? .34 : .4)), thick = straight > 0. ? 2.6 : 4.6;
    float gap = left ? 1. : smoothstep(2., 3., abs(p.y));
#else
    float along = 9., thick = 2.4, gap = smoothstep(2., 1., straight);
#endif
    along = min(along, uBody.z - cut - 14.); // a small folder has less room
    float s = max(depth - thick, side + depth * .9 - cut - along); // cut off at a slant
    float away = max(max(s, d), 0.);
    shine(accent, (.14 + .6 * uGlowStrength) * (ENDS == 5 ? 1. : gap) * exp(-away / 5.) * smoothstep(15., 6., away) * (.6 + .4 * swell));
    paint(mix(accent * (ENDS == 5 ? 1. - .4 * uv.y : 1.), vec3(1.), .5 * uHeat * smoothstep(thick, 0., depth)), inside * gap * solidAt(s));
#if ENDS == 6 // a second, thinner line inside
    shine(accent, inside * .8 * band(depth, 6.4, 7.5) * smoothstep(3., 0., side - cut - (upper == left ? 74. : 6.)));
#endif
  }
#endif

  // ---- lamps in the edges ----
#if STRIPS
  {
    float inwards = uBody.z - uEnd * (ENDS == 1 ? .575 : ENDS == 2 ? 1.2 : 1.05), width = ENDS == 1 ? 18. : 26.;
#if ENDS != 3
    lamp(p, accent, p.x < 0. ? -inwards : inwards, width, 1., uStrips * (.85 + .15 * swell));
#endif
#if ENDS == 1
    lamp(p, accent, uBody.z - uEnd * .56, 22., -1., uStrips);
#else
    lamp(p, accent, 0., 30., -1., uStrips);
#endif
  }
#endif
#if GUIDE && ENDS < 7
  lamp(p, accentAt(vec2(uSpot.x / (2. * uBody.z) + .5, .5)), uSpot.x, 22. + 3. * uSpot.y, 1., uGuide * (.8 + .4 * uSpot.y));
#endif
#if ELECTRIC
  if (abs(p.y - uBody.w + 3.) < 17.) {
    float bolt = uElectric * electricityAt(p) * smoothstep(10., 40., uBody.z - abs(p.x)) * smoothstep(17., 7., abs(p.y - uBody.w + 3.));
    shine(mix(accent, vec3(1.), clamp(bolt * .55 - .25, 0., .8)), min(bolt, 1.));
  }
#endif

#if RUNNER && ENDS < 8
  {
    float whole = 4. * (uBody.z + uBody.w), here = outline(p);
    for (int i = 0; i < 2; i++) {
      float trail = mod(uTime * 210. + float(i) * whole * .5 - here, whole);
      float ahead = whole - trail;
      float strength = uRunner * (exp(-trail / 130.) + exp(-ahead / 7.));
      vec3 c = i == 0 ? accent : accentAt(1. - uv);
      shine(mix(c, vec3(1.), .55 * exp(-trail / 26.)), strength * inside * band(depth, -2., 1.8));
      shine(c, strength * .55 * pow(clamp(1. - abs(d) / 14., 0., 1.), 3.));
    }
  }
#endif

#if SPARKS
  if (p.y < uBody.w) {
    float height = max(0., -uBody.w - p.y), sides = smoothstep(1., .94, abs(p.x) / uBody.z);
    float s = uEmbers * sparks(p, height) * sides * (inside > 0. ? .55 : 1.);
    shine(mix(accent, accentAt(1. - uv), .5) * .6 + vec3(.4) * min(s, 1.), min(s, 1.));
  }
#endif

  // Large soft gradients show steps at 8 bits per colour; a touch of noise hides them.
  if (sum.a > .003 && sum.a < .997) sum += (hash(gl_FragCoord.xy + .5) - .5) / 255.;
  sum = clamp(sum, 0., 1.);
  result = vec4(min(sum.rgb, vec3(sum.a)), sum.a);
}
`;
