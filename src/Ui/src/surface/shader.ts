// Draws one themed shape: the bar, or a folder panel. Everything a Photoshop skin used to hold is worked out per pixel
// from the look's settings, so it is sharp at any width and can move.
//
// All lengths are CSS pixels. "d" is the distance to the edge of the body: negative inside, positive outside.
// Colours stay in sRGB, because the original skins were blended that way too.

export const vertex = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0., 1.); }
`;

export const fragment = `#version 300 es
precision highp float;

uniform vec2 uCanvas;
uniform float uDpr;
uniform vec4 uBody;        // centre x, y, half width, half height
uniform float uTime;
uniform vec3 uMouse;       // x, y from the centre of the body; z fades in while the mouse is there

uniform vec3 uAccent, uAccent2;
uniform float uFlow, uCycle, uHeat;
uniform float uShape, uRadius, uShadow;
uniform float uMaterial;   // 0 solid, 1 glass, 2 carbon, 3 metal
uniform vec3 uFillTop, uFillBottom;
uniform float uFillOpacity, uFillTint;
uniform float uPattern, uPatternStrength; // 1 grid, 2 hexagons, 3 lines, 4 dots
uniform sampler2D uWall;
uniform vec4 uWallAt;      // canvas corner on the wallpaper picture, and the picture's size
uniform float uHasWall, uBend, uFringe;
uniform float uFrame, uFrameTint, uBevel, uBrushed, uRivets;
uniform vec3 uFrameTop, uFrameBottom;
uniform float uLightTop, uLightBottom, uLightSides, uFocus, uSheen;
uniform float uGlow, uGlowStrength, uInnerGlow, uInnerEnds, uBreathe;
uniform float uBrackets;
uniform float uRunner, uScan, uEnergy, uEmbers;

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

// ---- the shape ------------------------------------------------------------------------------------------------------

float edge(vec2 p) {
  float r = min(uRadius, min(uBody.z, uBody.w));
  if (uShape > 1.5) { // corners cut off at 45 degrees
    p = abs(p) - uBody.zw;
    p = p.y > p.x ? p.yx : p;
    p.y += r;
    if (p.y < 0. && p.y + p.x * -.41421356 < 0.) return p.x;
    if (p.x < p.y) return (p.x + p.y) * .70710678;
    return length(p);
  }
  vec2 q = abs(p) - uBody.zw + r, o = max(q, 0.);
  float corner = uShape > .5 ? pow(o.x * o.x * o.x * o.x + o.y * o.y * o.y * o.y, .25) : length(o);
  return corner + min(max(q.x, q.y), 0.) - r;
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
  return uCycle > 0. ? turnHue(c, uCycle * (uTime * .06 + uv.x * .4)) : c;
}

vec3 vivid(vec3 c, float amount) { return mix(vec3(dot(c, vec3(.299, .587, .114))), c, amount); }

vec4 sum = vec4(0.); // what has been painted so far, colour already multiplied by alpha

void paint(vec3 c, float a) { sum = vec4(c * a, a) + sum * (1. - a); }

/** Light adds up on whatever is there, and is still visible where there is nothing. */
void shine(vec3 c, float a) { sum = vec4(sum.rgb + c * a, sum.a + clamp(a, 0., 1.) * (1. - sum.a)); }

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

float patternAt(vec2 p, out float cell) {
  cell = 0.;
  float px = 1. / uDpr;
  if (uPattern < 1.5) {
    vec2 small = abs(fract(p / 12. + .5) - .5) * 12., big = abs(fract(p / 60. + .5) - .5) * 60.;
    float line = 1. - smoothstep(0., px, min(small.x, small.y) - .1);
    return max(line * .45, 1. - smoothstep(0., px, min(big.x, big.y) - .2));
  }
  if (uPattern < 2.5) {
    const vec2 step_ = vec2(1.7320508, 1.);
    vec2 q = p / 15.;
    vec2 a = mod(q, step_) - step_ * .5, b = mod(q - step_ * .5, step_) - step_ * .5;
    vec2 g = dot(a, a) < dot(b, b) ? a : b;
    cell = hash(floor((q - g) * 4. + .5) * .13);
    vec2 h = abs(g);
    return 1. - smoothstep(.25, .25 + px * 1.2, (.5 - max(dot(h, vec2(.8660254, .5)), h.y)) * 15.);
  }
  if (uPattern < 3.5) return 1. - smoothstep(.2, .2 + px, abs(fract((p.x + p.y) / 8.) - .5) * 5.6);
  return 1. - smoothstep(.7, .7 + px, length((fract(p / 8.) - .5) * 8.));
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

// ---------------------------------------------------------------------------------------------------------------------

void main() {
  vec2 at = vec2(gl_FragCoord.x, uCanvas.y * uDpr - gl_FragCoord.y) / uDpr;
  vec2 p = at - uBody.xy;
  if (abs(p.x) > uBody.z + 56.) { result = vec4(0.); return; } // the canvas is wider than the bar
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

  // ---- around the body ----
  if (uShadow > 0.) {
    float s = max(edge(p - vec2(0., 8.)), 0.);
    paint(vec3(0.), .6 * uShadow * pow(clamp(1. - s / 18., 0., 1.), 2.));
  }
  if (uGlow > 0. && d > -1.) {
    // A small halo fades in a straight line, a large one like real light.
    float g = pow(clamp(1. - max(d, 0.) / uGlow, 0., 1.), 1. + 1.2 * clamp((uGlow - 8.) / 24., 0., 1.));
    float reach = mix(middleY * mix(1., .2, uFocus), middleX, flat_);
    paint(accent, min(1., g * uGlowStrength * swell * (reach + follow * .8)));
  }
  if (uBrackets > 0.) {
    vec2 q = abs(p) - uBody.zw - 6.;
    float lengthY = min(uBrackets, uBody.w * .55);
    float bracket = min(length(vec2(q.x - clamp(q.x, -uBrackets, 0.), q.y)), length(vec2(q.x, q.y - clamp(q.y, -lengthY, 0.))));
    shine(accent, .4 * pow(clamp(1. - bracket / 6., 0., 1.), 2.));
    paint(hot, 1. - smoothstep(.9, .9 + 1. / uDpr, bracket));
  }

  // ---- the body ----
  float depth = -d, wall_ = uFrame > .5 ? uFrame + 1. : 0.; // the frame ends in a thin dark line
  if (inside > 0.) {
    vec3 fill = mix(uFillTop, uFillBottom, uv.y);
    float solid = uFillOpacity;
    if (uMaterial > .5 && uMaterial < 1.5) {
      vec3 tint = mix(fill, accent, uFillTint);
      if (uHasWall > .5) { fill = mix(glass(at, normal, d + wall_), tint, uFillOpacity); solid = 1.; }
      else { fill = tint; solid = .25 + .6 * uFillOpacity; }
    } else {
      if (uMaterial > 1.5 && uMaterial < 2.5) fill = fill + weave(p, uv) * .24;
      else if (uMaterial > 2.5) {
        float sweep = exp(-sq((uv.y - .28) * 3.6)) + .5 * exp(-sq((uv.y - .86) * 6.));
        float glint = exp(-sq((p.x - uMouse.x) / 200.)) * uMouse.z * uSheen;
        fill *= .82 + .5 * sweep + .35 * glint + .34 * streaks(p);
      }
      fill = mix(fill, accent * (.35 + .65 * dot(fill, vec3(1.))), uFillTint * middleX);
    }

    vec2 fromMouse = p - uMouse.xy;
    float near = exp(-dot(fromMouse, fromMouse) / 9000.) * uMouse.z;
    float sweepX = (fract(uTime * .16) * 1.5 - .25) * 2. - 1.; // a pause between two passes
    float behind = (sweepX * uBody.z - p.x);
    float beam = uScan * (exp(-behind * behind / 90.) + .45 * exp(-behind / 90.) * step(0., behind));

    if (uPattern > .5) {
      float cell;
      float lines = patternAt(p, cell);
      fill += accent * lines * uPatternStrength * (.22 + .5 * middleX + 1.1 * near * uSheen + 1.4 * beam);
      if (uPattern > 1.5 && uPattern < 2.5)
        fill += accent * uPatternStrength * .8 * (pow(cell, 5.) * (.25 + beam) + .5 * step(.4, cell) * near * uSheen);
    }
    if (uEnergy > 0.) {
      vec2 e = plasma(p);
      fill += uEnergy * (accent * e.x * .42 + mix(accent, vec3(1.), .25) * e.y * .95 + vec3(1.) * pow(e.y, 3.) * .6);
    }
    fill += accent * beam * .16;

    float into = depth - wall_;
    if (uInnerGlow > 0.) fill += accent * uInnerGlow * swell * mix(.3 + .7 * middle, middle, uFocus) * mix(1., 1. - flat_, uInnerEnds)
                              * mix(.8 * exp(-max(into, 0.) / 3.) + .45 * exp(-max(into, 0.) / 14.), clamp(1. - into / 12., 0., 1.), uInnerEnds);
    paint(fill, solid * inside);

    if (uMaterial > .5 && uMaterial < 1.5) {
      // Glass catches the light along its rim: strongest top left, answered bottom right.
      vec2 light = normalize(vec2(-.45 + follow * .6, -1.));
      float facing = dot(normal, light), rim = clamp(1. - into / 22., 0., 1.);
      float line = band(into, .2, 1.5);
      shine(vec3(1.), inside * line * (.85 * pow(max(facing, 0.), 3.) + .55 * pow(max(-facing, 0.), 4.) + .1 + .5 * follow));
      shine(vec3(1.), inside * rim * rim * rim * (.17 * max(facing, 0.) + .1 * max(-facing, 0.)));
      shine(vec3(1.), inside * .05 * smoothstep(.55, 0., uv.y));
    }

    // ---- frame ----
    if (uFrame > .5) {
      float in_ = clamp(depth / uFrame, 0., 1.);
      vec3 frame = mix(uFrameTop, uFrameBottom, uv.y);
      if (uBrushed > 0.) {
        vec2 grain = abs(normal.x) > .7 ? p.yx : p;
        float glint = exp(-sq((p.x - uMouse.x) / 160.)) * uMouse.z * uSheen;
        frame *= 1. + uBrushed * (.75 * streaks(grain * vec2(1., 1.4)) + .35 * sin(uv.x * 9. + 1.) * .5 + glint * .9);
      }
      frame = mix(frame, accent, uFrameTint * middle * mix(.5 + .5 * in_, 1. - .4 * in_, flat_)); // stronger next to the light
      frame += uBevel * .5 * dot(normal, vec2(-.25, -.97)) * cos(PI * in_) * (.35 + dot(frame, vec3(.6)));
      paint(frame, inside * band(depth, -2., uFrame));
      paint(accent * .12 * middle, inside * band(depth, uFrame, uFrame + 1.) * .8);
    }

    if (uRivets > 0.) {
      vec2 corner = vec2(uBody.z - wall_ - 11., uBody.w - wall_ - 11.);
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
  }

  // ---- light along the edges ----
  float up = max(-normal.y, 0.), down = max(normal.y, 0.);
  float edgeLight = uLightTop * up * up + uLightBottom * down * down;
  shine(hot, inside * band(depth, -2., 1.15) * min(1.4, edgeLight * (middleX + follow * 1.4)));
  float sideDepth = uFrame > .5 ? uFrame : -2.;
  shine(hot, inside * band(depth, sideDepth, max(sideDepth, 0.) + 1.15) * uLightSides * normal.x * normal.x * middleY);

  if (uRunner > 0.) {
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

  if (uEmbers > 0. && p.y < uBody.w) {
    float height = max(0., -uBody.w - p.y), sides = smoothstep(1., .94, abs(p.x) / uBody.z);
    float s = uEmbers * sparks(p, height) * sides * (inside > 0. ? .55 : 1.);
    shine(mix(accent, accentAt(1. - uv), .5) * .6 + vec3(.4) * min(s, 1.), min(s, 1.));
  }

  // Large soft gradients show steps at 8 bits per colour; a touch of noise hides them.
  if (sum.a > .003 && sum.a < .997) sum += (hash(gl_FragCoord.xy + .5) - .5) / 255.;
  sum = clamp(sum, 0., 1.);
  result = vec4(min(sum.rgb, vec3(sum.a)), sum.a);
}
`;
