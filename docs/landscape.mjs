// The desktop background in the README's pictures. Painted rather than a photo, so that every look gets one in its own
// colours and nobody's wallpaper ends up in the project.

/** Sky from top to horizon, the light on the horizon, and the mountains from far to near. */
export const moods = {
  'classic-red': { sky: ['#07040a', '#1d070d', '#5c1015', '#c23a24'], sun: '#ff7a4a', far: '#6d1a1d', near: '#070305', stars: 1 },
  'liquid-glass': { sky: ['#1a2f6b', '#4a55a8', '#b574b4', '#ffb08a'], sun: '#fff0cf', far: '#8f7fc0', near: '#141d45', stars: 0.5 },
  'neon-hud': { sky: ['#05040f', '#140a33', '#4a1472', '#d12f9c'], sun: '#ff8ad8', far: '#46207a', near: '#05060f', stars: 1 },
  'living-energy': { sky: ['#080304', '#250907', '#7a260c', '#ff8a2a'], sun: '#ffd28a', far: '#7a2c12', near: '#080303', stars: 0.8 },
  'carbon-metal': { sky: ['#14161b', '#2b2f37', '#5a606b', '#a9adb5'], sun: '#ffffff', far: '#5f656f', near: '#0b0c0e', stars: 0.5 },
  'classic-blue': { sky: ['#030812', '#07203c', '#0f5a86', '#5fd0e8'], sun: '#d8fbff', far: '#17587e', near: '#030a14', stars: 1 },
  'classic-pink': { sky: ['#0a0412', '#2a0c38', '#7d1f74', '#ff7ac2'], sun: '#ffd0e6', far: '#6b2370', near: '#08040f', stars: 1 },
  'classic-white': { sky: ['#0a0c11', '#1c2029', '#474e5c', '#aeb8c8'], sun: '#ffffff', far: '#4c5463', near: '#07080b', stars: 1 },
  'steam-inspired': { sky: ['#050a12', '#0f2036', '#24527c', '#7cc8f2'], sun: '#e2f6ff', far: '#2a567e', near: '#050a12', stars: 0.9 },
  'cursex-crimson': { sky: ['#040205', '#17060c', '#4d0a18', '#dc2036'], sun: '#ffa08c', far: '#560f1c', near: '#050204', stars: 1 },
  'cursex-neon-hud': { sky: ['#030204', '#12040a', '#430816', '#d81c34'], sun: '#ff9a88', far: '#4c0c1a', near: '#040203', stars: 1 },
  'cursex-dark-glass': { sky: ['#08080a', '#1b1a1f', '#4a2a30', '#b8444c'], sun: '#ffd8cc', far: '#4e3036', near: '#060507', stars: 0.8 },
  'cursex-metal-core': { sky: ['#060608', '#17171c', '#472228', '#d2452e'], sun: '#ffc9a8', far: '#4c2428', near: '#050506', stars: 0.8 },
  'cursex-cyber-pulse': { sky: ['#040207', '#150512', '#520a2a', '#f02746'], sun: '#ffa2b0', far: '#5a0f2c', near: '#040206', stars: 1 },
  'cursex-elite': { sky: ['#020203', '#0f0406', '#3a0a10', '#c42a22'], sun: '#ff9a7c', far: '#451014', near: '#030203', stars: 1 },
  'liquid-glass-ice': { sky: ['#123055', '#3b78ac', '#93c6e6', '#f3fbff'], sun: '#ffffff', far: '#7fb0d2', near: '#0d2440', stars: 0.4 },
  'matrix-terminal': { sky: ['#010402', '#03130a', '#0a4222', '#38e87c'], sun: '#d6ffe2', far: '#0f4a2a', near: '#010502', stars: 1 },
  titanium: { sky: ['#0d0e11', '#24262b', '#645a4c', '#ffbe5e'], sun: '#fff0cc', far: '#625a50', near: '#0a0a0c', stars: 0.6 },
  aurora: { sky: ['#030a18', '#0c2350', '#5a37a6', '#4fe6cf'], sun: '#d8fff6', far: '#2c3f8e', near: '#030914', stars: 1 },
  'retro-crt': { sky: ['#040604', '#111b10', '#39562c', '#c4e87c'], sun: '#fbffd2', far: '#3c5a34', near: '#050805', stars: 0.8 },
  'solar-flare': { sky: ['#0a0402', '#2e1005', '#963a08', '#ffb23a'], sun: '#fff0b4', far: '#8a3a0e', near: '#0a0402', stars: 0.8 },
  'neon-hud-overdrive': { sky: ['#04040f', '#0b1240', '#4b1a86', '#ff3cc8'], sun: '#9ff6ff', far: '#2c2a86', near: '#04050f', stars: 1 },
  'shade-gpt': { sky: ['#030204', '#10060a', '#3a0b12', '#b3201c'], sun: '#ff8a70', far: '#4a1117', near: '#040204', stars: 1 },
  toxic: { sky: ['#030705', '#08210f', '#17602a', '#8dff5a'], sun: '#eaffc8', far: '#1f6a35', near: '#030805', stars: 1 },
  'blue-pink': { sky: ['#040716', '#111452', '#5a249a', '#ff6ec0'], sun: '#ffc6e8', far: '#3f2a94', near: '#050614', stars: 1 },
};

/** Runs in the page. Returns a canvas with a mountain landscape; the same seed always gives the same mountains. */
export function landscape(width, height, dpr, mood, seed) {
  const canvas = new OffscreenCanvas(width * dpr, height * dpr), c = canvas.getContext('2d');
  c.scale(dpr, dpr);
  let state = seed * 7919 + 1;
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const parse = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  const mix = (a, b, k, alpha = 1) => `rgb(${parse(a).map((v, i) => Math.round(v + (parse(b)[i] - v) * k)).join(' ')} / ${alpha})`;
  const horizon = height * 0.62;

  const sky = c.createLinearGradient(0, 0, 0, horizon);
  [0, 0.42, 0.76, 1].forEach((at, i) => sky.addColorStop(at, mood.sky[i]));
  c.fillStyle = sky;
  c.fillRect(0, 0, width, height);

  for (let i = 0; i < (width * height) / 1100; i++) {
    const y = random() ** 1.7 * horizon * 0.85, bright = random();
    c.fillStyle = `rgb(255 255 255 / ${(0.12 + bright ** 4 * 0.8) * mood.stars * (1 - y / horizon)})`;
    c.beginPath();
    c.arc(random() * width, y, 0.4 + bright ** 3 * 0.8, 0, 7);
    c.fill();
  }

  const at = { x: width * 0.7, y: horizon * 0.98 }, reach = Math.max(width, height) * 0.5;
  const sun = c.createRadialGradient(at.x, at.y, 0, at.x, at.y, reach);
  sun.addColorStop(0, mix(mood.sun, mood.sun, 0, 0.85));
  sun.addColorStop(0.12, mix(mood.sun, mood.sky[3], 0.5, 0.45));
  sun.addColorStop(0.45, mix(mood.sky[3], mood.sky[3], 0, 0.1));
  sun.addColorStop(1, mix(mood.sky[3], mood.sky[3], 0, 0));
  c.fillStyle = sun;
  c.fillRect(0, 0, width, height);

  /** Peaks: several waves on top of each other, each half as high and twice as dense, folded to get sharp crests. */
  const ridge = (rough) => {
    const layers = Array.from({ length: 7 }, () => Array.from({ length: 600 }, random));
    return (x) => layers.reduce((sum, points, n) => {
      const p = (x / rough) * 2 ** n + 7, i = Math.floor(p), f = p - i, s = f * f * (3 - 2 * f);
      return sum + (1 - Math.abs((points[i % 600] * (1 - s) + points[(i + 1) % 600] * s) * 2 - 1)) / 2 ** (n + 1);
    }, 0);
  };

  const LAYERS = 6;
  for (let n = 0; n < LAYERS; n++) {
    const k = n / (LAYERS - 1), top = horizon * (0.9 + k * 0.42), high = height * (0.3 - k * 0.1), line = ridge(190 + k * 240);
    const y = (x) => top + high * 0.55 - line(x) * high;
    c.beginPath();
    c.moveTo(0, height);
    for (let x = 0; x <= width; x += 1) c.lineTo(x, y(x));
    c.lineTo(width, height);
    const fill = c.createLinearGradient(0, top - high * 0.4, 0, top + high * 1.1);
    fill.addColorStop(0, mix(mood.far, mood.near, k ** 0.8));
    fill.addColorStop(1, mix(mood.far, mood.near, k ** 0.8 * 0.72)); // haze in the valleys
    c.fillStyle = fill;
    c.fill();
    if (n < LAYERS - 1) continue;
    // A forest along the nearest ridge.
    c.fillStyle = mood.near;
    for (let x = -4; x < width + 4;) {
      const tall = 9 + random() * 19, wide = tall * 0.17, foot = y(Math.max(0, x)) + 3;
      c.beginPath();
      c.moveTo(x, foot - tall);
      for (let step = 1; step <= 4; step++) {
        c.lineTo(x + wide * (step / 4) * 1.5, foot - tall + (tall * step) / 4);
        c.lineTo(x + wide * (step / 4) * 0.8, foot - tall + (tall * step) / 4);
      }
      for (let step = 4; step >= 1; step--) {
        c.lineTo(x - wide * (step / 4) * 0.8, foot - tall + (tall * step) / 4);
        c.lineTo(x - wide * (step / 4) * 1.5, foot - tall + (tall * step) / 4);
      }
      c.fill();
      x += 2.5 + random() * 7;
    }
  }
  return canvas;
}
