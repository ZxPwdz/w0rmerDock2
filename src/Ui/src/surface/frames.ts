// The parts of the shader (see shader.ts) that draw the frames of the CurseX looks: an arrow of light, a lens, bolted steel,
// a frame with pulse bars, and one with silver points. They were drawn 88 pixels high, and everything here is measured in those
// pixels: "T" from the top, "L" from the left end, "R" from the right end (negative), and "D" from the first icon, where the
// compartment of the logo ends. "W" is the room from there to the right end, for what is spread along the bar.
// Shapes are drawn clockwise.

export const frameShapes = `
#define DRAWN (44. / uBody.w)
#define PX (DRAWN / uDpr)

float cut = 1., grain = 1., live = 1.; // where the body is, how the steel looks here, and how bright all light is

/** Two edges that meet in a slightly rounded corner. */
float meet(float a, float b, float r) { float h = max(r - abs(a - b), 0.); return max(a, b) + h * h / (4. * r); }

/** How far outside of an edge, and which way that edge faces. */
vec3 side(vec2 p, vec2 a, vec2 b) { vec2 d = normalize(b - a), n = vec2(d.y, -d.x); return vec3(dot(p - a, n), n); }
vec3 most(vec3 a, vec3 b) { return a.x > b.x ? a : b; }
vec3 quad(vec2 p, vec2 a, vec2 b, vec2 c, vec2 d) { return most(most(side(p, a, b), side(p, b, c)), most(side(p, c, d), side(p, d, a))); }
float off(vec2 p, vec2 a, vec2 b) { return side(p, a, b).x; }

/** Distance to a line through two, three or four places. */
float line(vec2 p, vec2 a, vec2 b) { vec2 d = b - a, e = p - a; return length(e - d * clamp(dot(e, d) / dot(d, d), 0., 1.)); }
float line(vec2 p, vec2 a, vec2 b, vec2 c) { return min(line(p, a, b), line(p, b, c)); }
float line(vec2 p, vec2 a, vec2 b, vec2 c, vec2 d) { return min(line(p, a, b, c), line(p, c, d)); }

/** Distance to a line along the bar: "at" is how far it stays away from the left end, its height, and how far from the right end. */
float edge(float x, float y, float far, vec3 at) { return length(vec2(max(max(at.x - far - x, x - far + at.z), 0.), y - at.y)); }

/** 1 where a distance in drawn pixels is negative. */
float full(float s) { return clamp(.5 - s / PX, 0., 1.); }

/** A line at distance 0. On a small dock it gets fainter rather than thinner than the screen can show. */
float wire(float s, float wide) { return full(abs(s) - max(wide, PX) * .5) * min(1., wide / PX); }

/** How close to a place along the bar. */
float spot(float x, float at, float wide) { return exp(-sq((x - at) / wide)); }

vec3 steelAt(float light) { return mix(uFrameBottom * .2, uFrameTop, light) * grain; }

/** A line of steel. */
void steel(float s, float wide, float light) { paint(steelAt(light), cut * wire(s, wide)); }

/** A piece of steel with bevelled edges and a shadow. */
void plate(vec3 s, float light) {
  float up = dot(s.yz, vec2(-.37, -.93));
  paint(vec3(0.), cut * .7 * sq(clamp(1. - s.x / 5., 0., 1.)) * step(0., s.x));
  paint(steelAt(light), cut * full(s.x));
  paint(up > 0. ? steelAt(light + .62 * up) : vec3(.01), cut * wire(s.x + .75, 1.4) * min(1., abs(up) * 1.1));
}

/** A tube of light: the glow around it, and itself with a hot middle. */
void neon(float s, float wide, float power, float hot) {
  float half_ = max(wide, PX) * .5, away = max(s - half_, 0.);
  power *= live;
  if (away > 22. || power < .004) return;
  shine(uAccent, power * uGlowStrength * (.86 * exp(-away / 1.7) + .4 * exp(-away / 6.) + .1 * exp(-away / 15.)) * smoothstep(22., 8., away));
  paint(mix(uAccent, vec3(1.), min(1., hot * uHeat * 1.6) * smoothstep(half_, half_ * .1, s)), min(power, 1.) * full(s - half_));
}

/** A surface that glows. */
void glowing(vec3 s, float power, float shade) {
  float away = max(s.x, 0.);
  power *= live;
  shine(uAccent, power * uGlowStrength * (.6 * exp(-away / 2.) + .4 * exp(-away / 6.)) * smoothstep(22., 8., away));
  paint(uAccent * shade, min(power, 1.) * full(s.x));
  paint(mix(uAccent, vec3(1.), .8 * uHeat), min(power, 1.) * wire(s.x + 1., 1.3) * max(dot(s.yz, vec2(-.3, -.95)), 0.));
}

float frame(vec2 q) {
  float far = uBody.z * DRAWN;
  vec2 l = vec2(q.x + far, q.y + 44.), r = vec2(q.x - far, q.y + 44.);
  float level = max(-l.y, l.y - 88.);
#if ENDS == 8 // an arrow, pointed at both ends
  float left = meet(off(l, vec2(42., 88.), vec2(0., 52.)), off(l, vec2(0., 52.), vec2(50., 0.)), 2.);
  float right = meet(off(r, vec2(-39., 0.), vec2(0., 35.)), meet(off(r, vec2(0., 35.), vec2(-2., 58.)), off(r, vec2(-2., 58.), vec2(-27., 88.)), 5.), 2.);
  return meet(level, max(left, right), 3.);
#elif ENDS == 9 // a lens, round at both ends
  return length(vec2(max(abs(q.x) - far + 44., 0.), q.y)) - 44.;
#elif ENDS == 10 // steel with its corners cut off
  float left = max(meet(off(l, vec2(30., 88.), vec2(4., 61.)), off(l, vec2(5., 26.), vec2(27., 0.)), 2.), meet(off(l, vec2(4., 61.), vec2(0., 47.)), off(l, vec2(0., 43.), vec2(5., 26.)), 4.));
  float right = max(meet(off(r, vec2(-29., 0.), vec2(-5., 25.)), off(r, vec2(-4., 60.), vec2(-28., 88.)), 2.), meet(off(r, vec2(-5., 25.), vec2(0., 43.)), off(r, vec2(0., 44.), vec2(-4., 60.)), 3.));
  return meet(level, max(left, right), 3.);
#elif ENDS == 11 // a body on a wider base, where the pulse bars stand
  float body = max(meet(84. - l.x, off(l, vec2(84., 27.), vec2(110., 0.)), 4.), meet(r.x + 50., off(r, vec2(-65., 0.), vec2(-50., 15.)), 4.));
  float base = max(max(69.5 - l.y, l.y - 88.), max(max(off(l, vec2(23., 88.), vec2(0., 73.)), off(l, vec2(0., 73.), vec2(5., 69.))), max(off(r, vec2(-5., 69.), vec2(0., 73.)), off(r, vec2(0., 73.), vec2(-23., 88.)))));
  return min(meet(level, body, 3.), base);
#else // silver points
  float left = meet(off(l, vec2(38., 88.), vec2(0., 44.4)), off(l, vec2(0., 44.4), vec2(40.3, 0.)), 1.5);
  float right = meet(off(r, vec2(-39.8, 0.), vec2(0., 44.4)), off(r, vec2(0., 44.4), vec2(-34.6, 88.)), 1.5);
  return meet(level, max(left, right), 2.);
#endif
}
`;

/** Steel and shadow, painted on the body. Needs what frameLights needs as well: see where they are used in shader.ts. */
export const frameBodies = `
    {
      float deep = -d * DRAWN, upper = smoothstep(.4, -.4, normal.y);

#if ENDS == 8 // ---- an arrow of light ----
#if ROOM
      float opens = off(m, vec2(-54.5, 75.), vec2(3.5, 9.5));
#else
      float opens = max(off(l, vec2(54., 79.5), vec2(18., 53.)), off(l, vec2(18., 53.), vec2(55., 9.5)));
#endif
      float icons = max(max(9.5 - T, T - 79.5), max(opens, max(off(r, vec2(-48., 9.5), vec2(-18.5, 41.)), off(r, vec2(-18.5, 41.), vec2(-44., 79.5)))));
      paint(vec3(.004), cut * .8 * full(-icons));
      paint(mix(vec3(.1, .1, .11), vec3(.014), smoothstep(6., 60., T)), cut * full(icons));
      shine(uAccent, cut * .05 * smoothstep(40., 88., T) * full(icons));

      steel(deep - .8, 1.4, mix(.13, .6, upper));
      steel(line(vec2(q.x, T), vec2(room - far + 3.5, 9.5), vec2(far - 48., 9.5)), 1.2, .30 + .24 * smoothstep(.45, .8, noise(vec2(q.x * .008, 5.))));
      steel(line(vec2(q.x, T), vec2(room - far - 130., 79.5), vec2(far - 44., 79.5)), 1.1, .26);
      paint(mix(uFrameTop * .2, uAccent, .55), cut * .8 * wire(line(r, vec2(-48., 9.5), vec2(-18.5, 41.), vec2(-44., 79.5)), 1.3));
      paint(mix(uFrameTop * .2, uAccent, .4), cut * .6 * wire(line(l, vec2(54., 82.5), vec2(18., 53.), vec2(55., 11.)), 1.2));
#if ROOM
      steel(line(m, vec2(-54.5, 75.), vec2(3.5, 9.5)), 1.5, .62 * smoothstep(86., 24., T));
      steel(line(l, vec2(90., 6.6), vec2(141., 6.6), vec2(153.6, 14.4), vec2(room - 100., 14.4)), 1.2, .5 * smoothstep(84., 104., L));
#endif

#elif ENDS == 9 // ---- a lens ----
      float lit = max(dot(normal, vec2(-.66, -.75)), 0.), answer = max(dot(normal, vec2(.5, -.87)), 0.), sides = smoothstep(104., 16., min(L, -R));
      shine(vec3(.84, .86, .92), cut * sides * (.5 * lit * lit + .3 * pow(answer, 4.) * step(0., q.x)) * exp(-max(deep - 2.5, 0.) / 8.5));
      shine(vec3(.84, .86, .92), cut * (.13 * smoothstep(24., 5., T) + .05 * smoothstep(60., 24., T)));
      float gleam = noise(vec2(q.x * .0052, 7.));
      steel(deep - .9, 1.6, (.2 + .3 * upper) + upper * .55 * smoothstep(.42, .8, gleam) + .42 * lit * sides * step(q.x, 0.) + .16 * sides * step(0., q.x));
      steel(deep - 5.4, 1.1, .12 + .26 * upper * (.4 + gleam) + .4 * sides * (lit * lit + .6 * answer * answer));

#elif ENDS == 10 // ---- bolted steel ----
      paint(vec3(.03, .03, .034), cut * full(max(10. - T, T - 78.)));
      paint(mix(vec3(.085, .085, .092), vec3(.012), smoothstep(8., 58., T)), cut * full(max(10. - T, T - 78.)));
      steel(deep - .8, 1.5, mix(.14, .56, upper));

      // the rails, and the frame around the icons
#if ROOM
      float from = room - far - 2.;
#else
      float from = -far + 41.;
#endif
      vec2 g = vec2(q.x, T);
      float starts = ROOM > 0 ? 24.4 - .714 * abs(T - 44.) - D : 6. - D; // along the chevron
      paint(steelAt(.05 + .08 * smoothstep(9., 1., T)), cut * full(max(max(1.4 - T, T - 8.4), max(starts, R + 42.))));
      paint(steelAt(.03 + .05 * smoothstep(79., 87., T)), cut * full(max(max(79.4 - T, T - 87.), max(starts, R + 40.))));
      steel(line(g, vec2(from, 10.), vec2(far - 41.7, 10.)), 1.9, .62 + .3 * smoothstep(.5, .8, noise(vec2(q.x * .007, 4.))));
      steel(line(g, vec2(from, 78.), vec2(far - 40.5, 78.)), 1.8, .5);

      if (L < 130.) { // the left end: a bracket with three bolts
        plate(quad(l, vec2(30., 3.), vec2(45.5, 9.5), vec2(20.8, 43.6), vec2(7.4, 43.6)), .34 + .2 * smoothstep(40., 4., T));
        plate(quad(l, vec2(7.4, 43.6), vec2(20.8, 43.6), vec2(41., 77.6), vec2(31., 82.)), .2);
        steel(line(l, vec2(47., 15.6), vec2(26.6, 43.6), vec2(47., 73.)), 1.1, .24);
        for (int i = 0; i < 3; i++) {
          vec2 b = l - (i == 0 ? vec2(31., 12.6) : i == 1 ? vec2(14., 43.6) : vec2(34.6, 74.6));
          paint(steelAt(.12 + .3 * smoothstep(2.6, -2.6, b.y)), cut * full(length(b) - 2.9));
          paint(vec3(.015), cut * full(length(b) - 1.7));
          if (i == 1) paint(uAccent, cut * .8 * full(length(b) - 1.2));
        }
      }
#if ROOM
      if (L < room + 30.) {
        plate(quad(l, vec2(46., 1.4), vec2(112., 1.4), vec2(112., 8.8), vec2(46., 8.8)), .17);
        plate(quad(l, vec2(112., 1.4), vec2(room - 32., 1.4), vec2(room - 46., 17.6), vec2(128., 17.6)), .13);
        steel(line(l, vec2(46., 8.8), vec2(112., 8.8), vec2(128., 17.8), vec2(room - 90., 17.8)), 1.5, .62);
        steel(line(l, vec2(43., 78.), vec2(114.6, 78.), vec2(121.6, 71.), vec2(room - 66., 71.)), 1.4, .44);
        plate(quad(m, vec2(-31., 1.4), vec2(-9., 1.4), vec2(-20., 14.), vec2(-43., 16.5)), .3);
        // a chevron between the logo and the icons
        plate(quad(m, vec2(-8., 1.), vec2(-1.5, 10.), vec2(-30.9, 43.6), vec2(-39., 43.6)), .2);
        plate(quad(m, vec2(-39., 43.6), vec2(-30.9, 43.6), vec2(-1.5, 78.), vec2(-8., 87.)), .1);
        steel(line(m, vec2(-8., 1.), vec2(-39., 43.6), vec2(-8., 87.)), 1.3, .62 * mix(.6, 1., smoothstep(60., 20., T)));
        steel(line(m, vec2(-1.5, 10.), vec2(-30.9, 43.6), vec2(-1.5, 78.)), 1.7, .84 * mix(.62, 1., smoothstep(60., 20., T)));
      }
#endif
      if (R > -150.) { // the right end
        plate(quad(r, vec2(-45., 2.4), vec2(-31., 2.4), vec2(-3., 43.4), vec2(-16., 43.4)), .40);
        plate(quad(r, vec2(-16., 43.4), vec2(-3., 43.4), vec2(-29., 85.), vec2(-40., 79.)), .17);
        paint(vec3(.012), cut * full(quad(r, vec2(-37.4, 9.), vec2(-31.4, 9.), vec2(-24.6, 19.4), vec2(-30.6, 19.4)).x));
        steel(line(r, vec2(-30.6, 19.8), vec2(-24.6, 19.8)), 1.2, .8);
        steel(line(r, vec2(-41.7, 10.), vec2(-17.4, 43.6), vec2(-40.5, 78.)), 1.9, .86 * mix(.6, 1., smoothstep(64., 20., T)));
        paint(steelAt(.16), cut * full(length(r - vec2(-10., 43.6)) - 2.4));
        paint(vec3(.9), cut * full(length(r - vec2(-10., 43.4)) - 1.));
      }

#elif ENDS == 11 // ---- a frame with pulse bars ----
      float body = max(84.5 - L, R + 50.5);
      paint(mix(vec3(.075, .075, .082), vec3(.008), smoothstep(2., 50., T)), cut * full(max(body, T - 80.)));
      paint(mix(steelAt(.09), vec3(.006), smoothstep(70., 78., T)), cut * full(-body) * step(69., T));
      steel(deep - .8, 1.4, mix(.1, .52, upper) + .22 * full(-body));
      shine(uAccent, cut * (.16 * exp(-abs(T - 80.) / 10.) + .1 * exp(-max(L - 84., 0.) / 14.) * smoothstep(12., 60., T)) * full(max(body, T - 80.)));
      steel(line(vec2(q.x, T), vec2(-far + 207., 10.4), vec2(-far + 262., 11.2)), 1.1, .34);
      steel(line(l, vec2(190., 1.4), vec2(196., 4.), vec2(207., 10.4)), 1.2, .4);
      steel(line(vec2(q.x, T), vec2(room - far + 40., 9.6), vec2(far - 66., 9.6)), 1., .15 + .2 * smoothstep(.45, .8, noise(vec2(q.x * .007, 2.))));

#else // ---- silver points ----
      paint(vec3(.004), cut * .8);
      paint(mix(vec3(.09, .09, .098), vec3(.012), smoothstep(8., 56., T)), cut * full(max(max(9.6 - T, T - 82.), max(max(off(l, vec2(45., 82.), vec2(15., 44.8)), off(l, vec2(15., 44.8), vec2(46.6, 9.4))), max(off(r, vec2(-43.6, 9.4), vec2(-15., 44.8)), off(r, vec2(-15., 44.8), vec2(-42.4, 82.)))))));
      steel(deep - .8, 1.5, mix(.13, .5, upper));
      paint(steelAt(.04 + .1 * smoothstep(6., 1., T)), cut * full(max(max(1.4 - T, T - 5.8), max(80. - L, R + 42.))));
      steel(line(vec2(q.x, T), vec2(room - far - 4., 10.6), vec2(far - 46., 10.6)), 1.1, .28 + .3 * smoothstep(.5, .8, noise(vec2(q.x * .007, 6.))));
      steel(line(vec2(q.x, T), vec2(-far + 44., 83.), vec2(far - 42., 83.)), 1.2, .28);

      if (L < 150.) { // the left point
        plate(quad(l, vec2(40.3, .4), vec2(47., 7.), vec2(13., 44.4), vec2(.8, 44.4)), .5 + .42 * smoothstep(44., 0., T));
        plate(quad(l, vec2(.8, 44.4), vec2(13., 44.4), vec2(44.5, 81.4), vec2(38.3, 87.4)), .17);
        plate(quad(l, vec2(40.3, .4), vec2(77.5, .4), vec2(81., 6.6), vec2(47., 6.6)), .62);
        steel(line(l, vec2(41., .8), vec2(1., 44.4)), 1.5, 1.05);
      }
#if ROOM
      if (L < room + 20.) { // the housing of the logo ends in a point of its own
        plate(quad(m, vec2(-113.5, .6), vec2(-47.6, .6), vec2(-50.4, 6.6), vec2(-109., 6.6)), .36);
        plate(quad(m, vec2(-48., .4), vec2(-9., 44.6), vec2(-18., 44.6), vec2(-51., 6.6)), .34 + .4 * smoothstep(8., 44., T));
        plate(quad(m, vec2(-18., 44.6), vec2(-9., 44.6), vec2(-43., 87.4), vec2(-47., 81.6)), .16);
        steel(line(m, vec2(-48., .8), vec2(-9.4, 44.6)), 1.4, .8);
        paint(steelAt(.3 * smoothstep(60., 14., T)), cut * wire(line(l, vec2(26., 45.), vec2(51.8, 14.), vec2(room - 58.4, 14.), vec2(room - 30.2, 45.)), 1.2));
      }
#endif
      if (R > -150.) { // the right point
        plate(quad(r, vec2(-39.8, .4), vec2(-.8, 44.4), vec2(-12., 44.4), vec2(-43.4, 8.)), .55 + .35 * smoothstep(0., 40., T));
        plate(quad(r, vec2(-12., 44.4), vec2(-.8, 44.4), vec2(-34.8, 87.4), vec2(-42., 81.2)), .17);
        steel(line(r, vec2(-39.8, .8), vec2(-1.2, 44.4)), 1.5, 1.05);
      }
#endif
    }
`;

/** Everything that shines. Painted last, because it reaches out of the body. */
export const frameLights = `
  {
    float sides = uLightSides, above = uLightTop, below = uLightBottom;

#if ENDS == 8 // ---- an arrow of light ----
    if (L < room + 40.) {
      neon(line(l, vec2(3.6, 50.4), vec2(38.5, 16.2)), 2.6, .95 * sides, .2 + .6 * spot(T, 33., 12.));
      neon(line(l, vec2(4., 54.), vec2(34., 78.8)), 3.6, sides, spot(T, 66., 9.));
      neon(line(l, vec2(55., 11.4), vec2(63., 9.7), vec2(124., 9.9)), 2.3, above * (.2 + .8 * smoothstep(118., 84., L)), .8 * spot(L, 76., 15.));
      neon(line(l, vec2(55., 82.4), vec2(129., 82.6), vec2(134.5, 79.6)), 2.1, .95 * below, .6 * spot(L, 96., 30.));
#if ROOM
      neon(line(m, vec2(-114., 12.8), vec2(-42., 13.2)), 2.3, above * smoothstep(-118., -66., D), .4);
      glowing(quad(m, vec2(-31.5, 2.2), vec2(-10.5, 1.2), vec2(-24.5, 15.4), vec2(-42., 14.4)), above, mix(1., .5, smoothstep(1., 15., T)));
#endif
    }
    { // pieces of light along the upper and the lower edge
      float one = spot(D, .133 * W, 58.), two = spot(D, .5 * W, 40.);
      neon(line(m, vec2(ROOM > 0 ? -9. : 14., 3.), vec2(.3 * W, 3.)), 2.2, above * (.5 * smoothstep(.29 * W, .15 * W, D) + .8 * one), .95 * spot(D, .133 * W, 42.));
      neon(edge(q.x, T, far, vec3(50., 3., 40.)), 2.2, above * (.85 * two + .28 * smoothstep(.36 * W, .42 * W, D) * smoothstep(.58 * W, .54 * W, D)), .95 * spot(D, .5 * W, 24.));
      neon(line(r, vec2(-170., 3.), vec2(-39.5, 3.)), 2.2, above * smoothstep(-165., -60., R), .3 * smoothstep(-90., -50., R));
      float three = spot(D, .133 * W, 44.), four = spot(D, .53 * W, 44.);
      neon(edge(q.x, T, far, vec3(46., 84.4, 32.)), 2.4, below * (1.1 * three + 1.05 * four), three + four);
      neon(line(m, vec2(-16., 84.4), vec2(36., 84.4)), 2.2, .8 * below, .7 * spot(D, 14., 18.));
    }
    if (R > -190.) {
      neon(line(r, vec2(-39.5, 3.2), vec2(-3.6, 35.6)), 4., sides, .95 * spot(T, 17., 12.));
      neon(line(r, vec2(-3.8, 37.), vec2(-21., 70.)), 2.6, .8 * sides * smoothstep(74., 52., T), .25);
      neon(line(r, vec2(-139., 81.4), vec2(-133., 84.8), vec2(-72., 84.8), vec2(-65.5, 82.)), 2.8, below, .95 * spot(R, -102., 30.));
      neon(line(r, vec2(-15., 86.5), vec2(5., 63.)), 2.2, .85 * sides * spot(T, 75., 9.), .7 * spot(T, 75., 6.));
    }
#define LOW 84.4

#elif ENDS == 9 // ---- a lens ----
    {
      float deep = -d * DRAWN, tight = spot(D, .087 * W, 24.) + spot(D, .536 * W, 22.) + spot(D, .765 * W, 18.);
      float upper = above * (.9 * spot(D, .087 * W, 44.) + .85 * spot(D, .536 * W, 40.) + .7 * spot(D, .765 * W, 30.));
      float lower = below * (.9 * spot(D, .095 * W, 36.) + .9 * spot(D, .54 * W, 30.) + .75 * spot(D, .765 * W, 28.) + .95 * spot(D, .915 * W, 40.)) + sides * spot(L, 60., 48.) * smoothstep(.05, .75, normal.y);
      neon(abs(deep - 1.5), 2.2, T < 44. ? upper : lower, T < 44. ? tight : .9 * (spot(D, .095 * W, 20.) + spot(D, .54 * W, 18.) + spot(D, .915 * W, 24.)) + .55 * spot(L, 62., 20.));
      neon(abs(deep - 5.4), 1.3, .55 * above * spot(L, 84., 30.) * step(T, 44.), .2);
      shine(uAccent, inside * uGlowStrength * .3 * live * (upper * exp(-T / 15.) * step(T, 44.) + lower * exp(-(88. - T) / 15.) * step(44., T)));
    }
#define LOW 86.2

#elif ENDS == 10 // ---- bolted steel ----
    if (L < room + 40.) {
      neon(line(l, vec2(7.6, 25.4), vec2(26.6, 2.6)), 3.7, sides, .5 * spot(T, 13., 8.));
      neon(line(l, vec2(6.4, 61.6), vec2(26., 82.8)), 3.4, sides, .7 * spot(T, 72., 7.));
#if ROOM
      neon(line(l, vec2(51., 82.6), vec2(105., 82.6)), 1.9, .7 * below, .2);
      neon(line(m, vec2(-90., 17.8), vec2(-43.5, 17.8), vec2(-31., 7.4), vec2(-17., 6.2)), 2.7, above * smoothstep(-96., -56., D), .55 * spot(D, -34., 14.));
      neon(line(m, vec2(-58.6, 72.8), vec2(-33.5, 72.8), vec2(-15., 84.4)), 2.7, below * smoothstep(-64., -50., D), .6 * spot(D, -38., 14.));
#endif
    }
    { // long lamps set into the rails, and shorter pieces of light beside them
      float half_ = min(58., .055 * W), lamp_ = max(abs(D - .333 * W) - half_, 0.);
      neon(length(vec2(lamp_, T - 4.6)), 3.2, above, .8 * spot(D, .333 * W, half_ * .8));
      neon(length(vec2(lamp_, T - 83.6)), 3.2, below, .8 * spot(D, .333 * W, half_ * .8));
      neon(edge(q.x, T, far, vec3(46., 4.6, 46.)), 2., above * .8 * spot(D, .1 * W, 46.), .8 * spot(D, .1 * W, 26.));
      neon(line(r, vec2(-130., 4.6), vec2(-46., 4.6)), 2., .6 * above * smoothstep(-128., -60., R), .1);
      neon(edge(q.x, T, far, vec3(46., 83.6, 44.)), 2.1, below * (.9 * spot(D, .117 * W, 44.) + .95 * spot(D, .525 * W, 26.)), .9 * (spot(D, .117 * W, 28.) + spot(D, .525 * W, 16.)));
    }
    if (R > -170.) {
      neon(line(r, vec2(-27.4, 2.8), vec2(-6.8, 25.)), 3.7, sides, .5 * spot(T, 13., 8.));
      neon(line(r, vec2(-26.4, 83.), vec2(-5.4, 60.6)), 3.4, sides, .5 * spot(T, 72., 8.));
      neon(line(r, vec2(-34., 74.), vec2(-18., 53.)), 1.6, .7 * sides, .1);
      neon(line(r, vec2(-137., 80.6), vec2(-131., 83.4), vec2(-71., 83.4), vec2(-65., 80.6)), 2.8, below, .9 * spot(R, -101., 28.));
    }
#define LOW 83.6

#elif ENDS == 11 // ---- a frame with pulse bars ----
    if (T < 72. && (L < 100. || R > -66.)) {
      bool first = L < 100.;
      float x = first ? L - 6.2 : -R - 3.6, nearest = floor(x / 8.6);
      for (float n = nearest - 1.; n < nearest + 1.5; n++) {
        if (n < 0. || n > (first ? 8. : 4.)) continue;
        float high = first ? (n < 1. ? 13. : n < 2. ? 10. : n < 3. ? 30. : n < 4. ? 23. : n < 5. ? 57. : n < 6. ? 41. : n < 7. ? 84. : n < 8. ? 50. : 20.) : (n < 1. ? 29. : n < 2. ? 20. : n < 3. ? 35. : n < 4. ? 53. : 82.);
        float seat = n * 3.7 + (first ? 0. : 21.), peak = high;
#if RUNNER
        { // each has a rhythm of its own, and all of them a common one
          float t = uTime * 1.9, beat = exp(-3.2 * fract(uTime * .95 + n * .02)), low = noise(vec2(seat, t)), before = max(low, noise(vec2(seat, t - .7)));
          high = mix(high, high * (.5 + .74 * low) + 12. * beat, uRunner);
          peak = mix(peak, peak * (.5 + .74 * before) + 9., uRunner);
        }
#endif
        high = min(high, 84.);
        float across = abs(x - (n + .5) * 8.6) - 3., up_ = 69.5 - T, s = max(across, max(-up_, up_ - high));
        s = max(across, 0.) > 0. && up_ > high ? length(vec2(across, up_ - high)) : s;
        float share = clamp(up_ / high, 0., 1.), stripes = .93 + .07 * cos((x - (n + .5) * 8.6) * 2.1);
        float outside = first ? full(L - 84.) : full(-R - 50.); // behind the body
        shine(uAccent, outside * uGlowStrength * (.8 * exp(-max(s, 0.) / 1.8) + .42 * exp(-max(s, 0.) / 5.5)) * smoothstep(17., 6., s) * step(-.5, up_));
        paint(mix(uAccent * (.84 + .16 * share), vec3(1.), .1 + .42 * smoothstep(5., 0., high - up_)) * stripes, outside * full(s));
        float cap = max(across + .4, abs(up_ - min(peak + 6., 96.)) - .8);
        paint(uAccent, outside * .8 * full(cap) * step(24., high));
      }
    }
    if (L < room + 40.) {
      neon(line(l, vec2(85.4, 27.), vec2(84.8, 45.), vec2(89., 59.), vec2(97., 67.)), 1.9, sides * smoothstep(20., 52., T), .5 * smoothstep(40., 66., T));
      neon(line(l, vec2(52., 77.6), vec2(91., 77.6)), 1.4, .55 * sides, 0.);
      neon(line(l, vec2(112., 4.8), vec2(191., 4.6)), 2.8, .62 * above * smoothstep(100., 130., L), .05);
#if ROOM
      neon(line(m, vec2(-56., 79.8), vec2(-38.5, 71.6), vec2(-12., 71.6), vec2(-3., 79.8)), 1.9, .95 * below, .5 * spot(D, -25., 16.));
#endif
    }
    { // the line it all stands on
      float one = spot(D, .123 * W, 60.) + spot(D, .3 * W, 52.) + spot(D, .52 * W, 56.) + spot(D, .8 * W, 60.) + .8 * spot(L, 112., 26.);
      neon(line(vec2(q.x, T), vec2(97. - far, 67.), vec2(111. - far, 79.8), vec2(far - 70., 79.8), vec2(far - 51., 65.)), 2.7, below * (.74 + .5 * one), .3 + .8 * one);
      neon(edge(q.x, T, far, vec3(112., 1.6, 68.)), 1.4, .5 * above * (spot(D, .56 * W, 90.) + spot(R, -190., 50.)), .1);
    }
    if (R > -110.) neon(line(r, vec2(-64., 77.8), vec2(-34., 77.8)), 1.5, .6 * sides, 0.);
#define LOW 79.8

#else // ---- silver points ----
    if (L < room + 30.) {
      neon(line(l, vec2(80., 9.4), vec2(46.6, 9.4), vec2(15., 44.8)), 3.3, sides, .5 * spot(T, 14., 14.));
      neon(line(l, vec2(15., 44.8), vec2(45., 81.)), 2.9, sides, .35 * spot(T, 70., 14.));
#if ROOM
      neon(line(l, vec2(45., 82.6), vec2(room - 118., 82.6)), 1.6, .75 * below * smoothstep(room - 110., room - 160., L), .3);
      neon(line(m, vec2(-109., 9.4), vec2(-52., 9.4)), 3.6, above, .4);
      neon(line(m, vec2(-52., 9.4), vec2(-20.6, 44.8)), 3.6, sides, .6 * spot(T, 22., 14.));
      neon(line(m, vec2(-20.6, 44.8), vec2(-47., 81.)), 3.2, sides, .45 * spot(T, 66., 12.));
      neon(line(m, vec2(-94., 82.6), vec2(-47., 82.6)), 1.4, .5 * below, .1);
#endif
    }
    {
      float one = spot(D, .145 * W, 58.) + .7 * spot(D, .29 * W, 36.) + .8 * spot(D, .42 * W, 44.) + .7 * spot(D, .547 * W, 40.);
      float end_ = smoothstep(-190., -70., R);
      vec2 g = vec2(q.x, T);
      neon(line(g, vec2(room - far - (ROOM > 0 ? 26. : -6.), 7.6), vec2(far - 45., 7.6)), 2.2, above * (.36 * smoothstep(-26., 30., D) + .8 * one + end_), .8 * one + .5 * spot(R, -70., 40.));
      neon(line(g, vec2(room - far - (ROOM > 0 ? 40. : -4.), 83.), vec2(far - 43., 83.)), 1.9, below * (.9 * spot(D, .15 * W, 46.) + .5 * spot(D, .42 * W, 60.) + .8 * end_), .6 * spot(D, .15 * W, 24.));
    }
    if (R > -90.) {
      neon(line(r, vec2(-46., 8.4), vec2(-43.6, 8.8), vec2(-15., 44.8)), 3.3, sides, .55 * spot(T, 20., 14.));
      neon(line(r, vec2(-15., 44.8), vec2(-42.4, 81.)), 3.2, sides, .5 * spot(T, 66., 14.));
    }
#define LOW 83.
#endif

#if GUIDE
    { // a piece of light that glides to the icon under the mouse
      float x = q.x - uSpot.x * DRAWN, power = uGuide * uSpot.y;
      neon(length(vec2(max(abs(x) - 22., 0.), T - LOW)), 2.9, power, spot(x, 0., 15.));
      shine(uAccent, inside * power * uGlowStrength * .55 * exp(-sq(x / 34.) - sq((T - LOW) / 21.)));
    }
#endif
  }
`;
