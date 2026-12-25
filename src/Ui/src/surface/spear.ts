// The parts of the shader (see shader.ts) that draw a bar like a spear: pointed at both ends and set in steel, with pieces of
// red light in its edges. It was drawn 109 pixels high, and everything here is measured in those pixels: "q" from the middle,
// "l" and "r" from the left and the right point, "t" from the top, and depths from the outline.

/** The outline. */
export const spearShape = `
#define DRAWN (54.5 / uBody.w)
#define PX (DRAWN / uDpr)

/** Two edges that meet in a slightly rounded corner. */
float meet(float a, float b, float r) { float h = max(r - abs(a - b), 0.); return max(a, b) + h * h / (4. * r); }

/** Distance to the outline moved inwards by so much: at the top, the bottom, the left and the right point. */
float spear(vec2 q, vec4 inwards) {
  float far = uBody.z * DRAWN, up = -q.y - 54.5 + inwards.x, down = q.y - 54.5 + inwards.y;
#if CREST
  up += 14.5 * step(q.x + far, 126.); // lower on the far side of the emblem, which hides the step
#endif
  vec2 l = vec2(q.x + far, q.y), r = vec2(q.x - far, q.y);
  float left = meet(dot(l + vec2(0., 3.5), vec2(-.783, -.622)), dot(l - vec2(0., 2.), vec2(-.7071, .7071)), 5.) + inwards.z;
  float right = meet(dot(r + vec2(0., 17.), vec2(.639, -.769)), dot(r + vec2(0., 12.), vec2(.851, .525)), 5.) + inwards.w;
  return meet(max(up, down), max(left, right), 7.);
}

/** 1 where a distance in drawn pixels is negative. */
float full(float s) { return clamp(.5 - s / PX, 0., 1.); }

/** A line at a depth. On a small dock it gets fainter rather than thinner than the screen can show. */
float wire(float depth, float at, float wide) { return full(abs(depth - at) - max(wide, PX) * .5) * min(1., wide / PX); }

/** A flat piece between two depths ("to.xy") and two places ("from.xy"), whose ends lean by "lean" for each pixel down. */
float slab(vec2 at, vec2 from, vec2 to, vec2 lean) {
  float down = at.y - to.x;
  return max(max(from.x + lean.x * down - at.x, at.x - from.y - lean.y * down), max(to.x - at.y, at.y - to.y));
}

/** A piece of red light: the glow around it, and itself with a hot line along the middle. */
void ember(float s, float core, float strength) {
  float away = max(s, 0.);
  shine(uAccent, strength * (.34 * exp(-away / 2.2) + .16 * exp(-away / 6.)) * smoothstep(17., 7., away));
  paint(mix(uAccent, vec3(1.), .04 + .62 * core), min(strength, 1.) * full(s));
}
`;

/** Steel and shadow, painted on the body. Needs "inside" and "normal". */
export const spearBody = `
    {
      vec2 q = p * DRAWN;
      float whole = 2. * uBody.z * DRAWN, l = q.x + whole * .5, r = whole - l, t = q.y + 54.5, deep = -d * DRAWN;
      float glint = exp(-sq((p.x - uMouse.x) / 130.)) * uMouse.z * uSheen;
      float grain = .72 + .5 * noise(vec2(q.x * .011, 3.)) + .12 * noise(vec2(q.x * .13, q.y * .9)) + 1.1 * glint;
      float upper = smoothstep(.5, -.5, normal.y), start = smoothstep(560., 380., l); // the light falls on the upper left

      float inner = spear(q, vec4(9., 6.5, 5.5, 7.5)); // the second line
      float third = spear(q, vec4(12., 16.8, 17.5, 16.));

      // between the two lines it is darker, with a dull shine in the upper channel
      paint(vec3(.012), inside * .82 * full(-inner));
      paint(uFrameBottom, inside * wire(t, 4.6, 2.2) * upper * .5 * smoothstep(.45, .95, noise(vec2(q.x * .006, 9.))));
      shine(uAccent, inside * wire(t, 5., 1.6) * .42 * smoothstep(180., 220., l) * smoothstep(350., 230., l));
      paint(vec3(0.), inside * .5 * exp(-max(-inner, 0.) / 3.) * full(inner));

      // light that comes up from the lower edge, stronger near its red pieces
      float warm = .35 + .65 * max(smoothstep(420., 200., l), smoothstep(360., 170., r)) + .5 * smoothstep(.5, .9, noise(vec2(q.x * .008, 21.)));
      shine(uAccent, inside * .16 * warm * exp(-max(109. - t, 0.) / 13.));

      // steel at the left point, along the upper right corner, and around the lower right one
      float leftBand = full(max(-inner - .4, max(l - 126., q.y + 5.))) * inside;
      paint(uFrameTop * (.16 + .20 * smoothstep(-5., -40., q.y)) * grain, leftBand);
      float corner = slab(vec2(-r, t), vec2(-64., 0.), vec2(-9., 6.4), vec2(-1., 0.));
      float along = dot(vec2(-r, q.y + 17.), vec2(-.769, -.639)); // from the right point up its slope
      float slope = max(max(12. - along, -q.y - 54.5 + 1.), abs(deep - 6.9) - 1.7);
      float bend = min(max(corner, deep - 6.4), max(slope, along - 60.));
      paint(vec3(0.), inside * .55 * full(bend - 1.6));
      paint(uFrameTop * (.62 + .22 * smoothstep(54., 18., r)) * grain, inside * full(bend));

      // the lines themselves
      float outer = mix(mix(.30, .24, smoothstep(.3, .8, normal.x)), .82, upper);
      paint(uFrameTop * outer * grain, inside * wire(deep, .75, 1.5));
      float second = upper * mix(.30, .66, start) + (1. - upper) * mix(.34, .46, smoothstep(.2, .8, abs(normal.x)));
      vec3 rust = mix(uFrameTop, mix(uFrameBottom, uAccent, .35), (1. - upper) * .55);
      paint(rust * second * grain, inside * wire(-inner, .7, 1.4));
      shine(uAccent, inside * wire(-inner, .7, 1.6) * (1. - upper) * .55 * smoothstep(640., 720., l) * smoothstep(900., 800., l) * step(300., r));
      float foot = slab(vec2(-r, t), vec2(-118., -36.), vec2(100.2, 103.2), vec2(-.9, 0.));
      paint(uFrameTop * .56 * grain, inside * full(max(foot, inner - .2)));
      float heel = slab(vec2(l, t), vec2(299., 336.), vec2(99.6, 102.), vec2(1., .4));
      paint(uFrameTop * .52 * grain, inside * full(heel));

      // the third line: fine, and made of pieces
      float level = l < 386. ? 95.6 : r < 206. ? 92.2 : r < 272. ? 96.6 : 92.2;
      float straight = smoothstep(60., 80., l) * smoothstep(38., 50., r), sharp = wire(t, level, 1.2) * straight;
      float bright = smoothstep(330., 372., l) * step(l, 385.) * .56 + step(r, 270.) * .30 * step(l, 1e4) * step(386., l) + step(l, 334.) * .12;
      paint(uFrameTop * bright * grain, inside * sharp);
      float lit = step(447., l) * step(272., r) * (.16 + .5 * smoothstep(760., 460., l) + .24 * smoothstep(.55, .95, noise(vec2(q.x * .010, 40.))));
      paint(mix(uAccent, vec3(1.), .14), inside * sharp * lit);
      shine(uAccent, inside * lit * .30 * exp(-abs(t - level) / 4.) * straight * smoothstep(440., 540., l));
      shine(vec3(1., .75, .7), inside * step(272., r) * .8 * exp(-sq((l - 509.) / 5.)) * wire(t, level, 1.6));
      paint(mix(uFrameTop, uAccent, .5) * (q.y > -2. ? .56 : .16), inside * wire(-third, .6, 1.1) * step(l, 80.));
      paint(uAccent, inside * wire(-third, .6, 1.1) * step(r, 56.) * .30);
    }
`;

/** The strip on the upper edge, and everything that shines. Painted last, because it reaches out of the body. */
export const spearLight = `
  {
    vec2 q = p * DRAWN;
    float whole = 2. * uBody.z * DRAWN, l = q.x + whole * .5, r = whole - l, t = q.y + 54.5, deep = -d * DRAWN, down = -q.y - 17.;
    float glint = exp(-sq((p.x - uMouse.x) / 130.)) * uMouse.z * uSheen;

    // a raised strip of brushed steel, that slopes down into the edge again
    float until = min(382., whole - 190.);
    if (until > 260.) {
      float strip = max(max(208. - 1.4 * t - l, l - until - 1.25 * (t + 7.5)), max(-t - 7.6, t - .4));
      float shade = .42 + .30 * exp(-sq((l - 240.) / 26.)) + .16 * smoothstep(300., 380., l) + .12 * noise(vec2(q.x * .05, q.y * 3.)) + 1.2 * glint;
      paint(vec3(0.), .55 * full(strip - 1.4));
      paint(uFrameTop * shade, full(strip));
      paint(uFrameTop * (1.02 + glint), full(strip) * max(wire(t, -6.9, 1.5), .7 * wire(t, -.3, 1.2)));
      paint(uFrameTop, full(strip) * wire(l - 1.25 * (t + 7.5), until - 1., 1.8) * .9);
      ember(slab(vec2(l, t), vec2(until + 5., until + 42.), vec2(.9, 6.6), vec2(1.05, 1.05)), .9 * wire(t, 2.7, 1.6), .95);
    }

    // red light set into the edges: the lower left, two pieces at the bottom, and the right point
    float climb = dot(vec2(l, q.y - 2.), vec2(.7071));
    ember(max(max(max(4. - climb, -q.y), climb - 62. + 2. * (deep - 2.)), abs(deep - 2.5) - 2.1), .55 * wire(deep, 2.2, 1.8), .95);
    ember(slab(vec2(l, t), vec2(100., min(297., whole - 260.)), vec2(100., 104.6), vec2(0., 1.1)), .8 * wire(t, 100.9, 1.3), .9);
    float second = slab(vec2(-r, t), vec2(-200., -118.), vec2(100., 104.8), vec2(-1.2, -.9));
    shine(uAccent, inside * .16 * full(slab(vec2(-r, t), vec2(-205., -122.), vec2(104.8, 108.4), vec2(-1.2, -.9))));
    ember(second, .8 * wire(t, 100.9, 1.3), .9);
    float along = dot(vec2(-r, down * -1.), vec2(-.769, -.639)), below = dot(vec2(-r, q.y + 12.), vec2(-.525, .851));
    ember(max(max(max(-1. - along, q.y + 13.), along - 47. - .8 * (deep - 3.)), abs(deep - 3.3) - 2.1), .30 * wire(deep, 2., 1.6), .95);
    shine(uAccent, inside * .60 * full(max(max(-1. - below, -14. - q.y), abs(deep - 3.) - 2.6)) * smoothstep(56., 4., below) * step(r, 60.));
    paint(uFrameTop * 1.05, inside * wire(deep, .75, 1.5) * step(q.y, -16.) * step(r, 48.) * .92);

    float straight = smoothstep(60., 80., l) * smoothstep(38., 50., r);
#if GUIDE
    { // light runs from the icon under the mouse along the lower edge, and lies as a flat ring under the icon
      float at = uSpot.x * DRAWN, off = q.x - at, away = abs(off), near = uSpot.y * uGuide, high = t - 92.2;
#if PULSE
      near *= 1. - step(0., uPulse.y) * smoothstep(0., .08, uPulse.y) * smoothstep(1.15, .65, uPulse.y); // the energy of a click takes its place
#endif
      float until = min(350., whole * .5 + sign(off) * -at - 60.) * uSpot.y;
      float line = near * inside * straight * (away < until ? .42 + .58 * exp(-sq((away - until) / 120.)) : exp(-(away - until) / 55.));
      shine(uAccent, line * (.34 * exp(-abs(high) / 2.6) + .16 * exp(-abs(high) / 9.)));
      paint(mix(uAccent, vec3(1.), .22), line * wire(t, 92.2, 1.8));
      float flare = away - until;
      shine(uAccent, near * inside * .8 * exp(-sq(flare / 34.) - sq(high / 5.)));
      shine(vec3(1., .84, .80), near * inside * (exp(-sq(flare / 8.) - sq(high / 1.7)) + .55 * exp(-sq(flare / 30.) - sq(high / 1.0))));

      vec2 e = vec2(off / 47., (t - 94.) / 9.4);
      float round_ = length(e) + 1e-4, slope = length(e / vec2(47., 9.4)) / round_, rim = (round_ - 1.) / slope, front = smoothstep(-1.1, .9, e.y);
      shine(uAccent, near * (.62 * exp(-round_ * round_ * 1.1) + .42 * exp(-abs(rim) / 2.4) * (.4 + .6 * front)) * smoothstep(3., 1.6, round_));
      paint(mix(uAccent, vec3(1.), .12 + .5 * front), near * wire(rim, 0., 1.4) * (.45 + .5 * front));
      paint(mix(uAccent, vec3(1.), .1), near * wire((round_ - .76) / slope, 0., 1.1) * .6);
      shine(vec3(1., .80, .76), near * .95 * exp(-sq(off / 20.) - sq((t - 102.8) / 1.5)));
    }
#endif
#if PULSE
    if (uPulse.y >= 0.) { // energy runs from the icon that was clicked to both points
      float off = abs(q.x - uPulse.x * DRAWN), front = 30. + uPulse.y * 1700.;
      float lit = uPulseStrength * smoothstep(front + 10., front - 70., off) * exp(-2.4 * max(uPulse.y - off / 1700. - .22, 0.));
      float close = exp(-max(off - 96., 0.) / 80.), points = smoothstep(120., 40., min(l, r));
      float edges = max(slab(vec2(off, t), vec2(94., 1e4), vec2(-.2, 3.2), vec2(-.9, 0.)), 40. - min(l, r));
      edges = min(edges, max(slab(vec2(off, t), vec2(91., 1e4), vec2(100.6, 104.), vec2(1.2, 0.)), 40. - min(l, r)));
      paint(mix(uAccent, vec3(1.), .5 * close), inside * min(1., lit * (.5 + close)) * full(edges));
      float bracket = min(abs(off - 94. + 1.2 * (t - 3.)) * .64 + 20. * step(5.6, abs(t - 6.4) + 2.), abs(off - 92. - 1.1 * (t - 101.)) * .67 + 20. * step(5.6, abs(t - 97.4) + 2.));
      paint(mix(uAccent, vec3(1.), .3), inside * lit * full(bracket - .8));
      shine(uAccent, lit * inside * (.5 * wire(t, 10., 1.6) + .7 * wire(t, 92.2, 1.6)) * straight * step(100., off));
      shine(uAccent, lit * (.34 + .5 * points + .3 * close) * exp(-abs(d) * DRAWN / 5.) * smoothstep(17., 8., abs(d) * DRAWN) * smoothstep(60., 100., off));
      paint(mix(uAccent, vec3(1.), .35), inside * lit * points * wire(deep, 1.6, 2.6));
    }
#endif
  }
`;
