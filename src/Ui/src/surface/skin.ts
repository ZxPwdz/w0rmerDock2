// Photoshop skins. v1 stretched the whole picture, corners and all, which is why "extended" copies were needed. Here
// only the plain middle stretches: these functions find out how much of each side has to keep its shape.

export interface Slices { top: number; right: number; bottom: number; left: number }

export interface Skin { url: string; width: number; height: number; slices: Slices }

/**
 * How far detail reaches in from the start of one axis. Detail means a visible jump between neighbouring lines, so
 * corners, brackets and name tags count, while soft gradients along the bar do not.
 */
export function detail(jumps: ArrayLike<number>, limit: number, visible = 12): number {
  let last = 0;
  for (let i = 0; i < limit; i++) if (jumps[i] > visible) last = i + 1;
  return last;
}

/** The biggest colour jump between each pair of neighbouring columns (or rows). */
export function jumpsAlong(pixels: Uint8ClampedArray, width: number, height: number, axis: 'columns' | 'rows'): Float32Array {
  const lines = axis === 'columns' ? width : height, across = axis === 'columns' ? height : width;
  const jumps = new Float32Array(lines);
  const offset = (line: number, k: number) => (axis === 'columns' ? k * width + line : line * width + k) * 4;
  for (let line = 0; line < lines - 1; line++) {
    for (let k = 0; k < across; k++) {
      const a = offset(line, k), b = offset(line + 1, k), alphaA = pixels[a + 3] / 255, alphaB = pixels[b + 3] / 255;
      let jump = Math.abs(pixels[a + 3] - pixels[b + 3]);
      for (let c = 0; c < 3; c++) jump = Math.max(jump, Math.abs(pixels[a + c] * alphaA - pixels[b + c] * alphaB));
      if (jump > jumps[line]) jumps[line] = jump;
    }
  }
  return jumps;
}

export function findSlices(pixels: Uint8ClampedArray, width: number, height: number): Slices {
  const spare = 3; // a little further in, clear of anti-aliased edges
  const side = (axis: 'columns' | 'rows', length: number) => {
    const jumps = jumpsAlong(pixels, width, height, axis);
    const limit = Math.floor(axis === 'columns' ? length * 0.3 : length * 0.45);
    const fit = (n: number) => Math.min(limit, Math.max(4, n + spare));
    return [fit(detail(jumps, limit)), fit(detail(jumps.slice(0, length - 1).reverse(), limit))];
  };
  const [left, right] = side('columns', width), [top, bottom] = side('rows', height);
  return { top, right, bottom, left };
}

const loaded = new Map<string, Promise<Skin>>();

export function loadSkin(url: string): Promise<Skin> {
  let skin = loaded.get(url);
  if (!skin) {
    skin = (async () => {
      const image = new Image();
      image.src = url;
      await image.decode();
      const { naturalWidth: width, naturalHeight: height } = image;
      const c = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
      c.drawImage(image, 0, 0);
      return { url, width, height, slices: findSlices(c.getImageData(0, 0, width, height).data, width, height) };
    })();
    loaded.set(url, skin);
  }
  return skin;
}
