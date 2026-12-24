// What it takes to record a page as a moving picture: a clock that only runs when told to, so that every frame shows
// exactly its own moment however long it takes to save, and a writer for animated WebP files.

/** Runs in the page before anything else. After holdClock() time stands still until passTime(milliseconds). */
export function stopwatch() {
  const now = performance.now.bind(performance), frame = requestAnimationFrame.bind(window);
  const later = setTimeout.bind(window), forget = clearTimeout.bind(window), skip = cancelAnimationFrame.bind(window);
  let time = null, id = 1e9, frames = new Map(), timers = new Map();

  performance.now = () => time ?? now();
  window.requestAnimationFrame = (run) => (time === null ? frame(run) : (frames.set(++id, run), id));
  window.cancelAnimationFrame = (n) => void (frames.delete(n) || skip(n));
  window.setTimeout = (run, ms = 0, ...rest) => (time === null ? later(run, ms, ...rest) : (timers.set(++id, { at: time + ms, run: () => run(...rest) }), id));
  window.clearTimeout = (n) => void (timers.delete(n) || forget(n));

  window.holdClock = () => { time = now(); };
  window.passTime = async (ms) => {
    for (const steps = Math.max(1, Math.round(ms / 17)), end = time + ms; time < end - 0.01;) {
      time += ms / steps;
      for (const [n, timer] of [...timers].sort((a, b) => a[1].at - b[1].at)) if (timer.at <= time && timers.delete(n)) timer.run();
      const due = [...frames.values()];
      frames.clear();
      due.forEach((run) => run(time));
      for (const a of document.getAnimations()) {
        a.pause();
        const at = (a.currentTime ?? 0) + ms / steps;
        if (at >= a.effect.getComputedTiming().endTime) a.finish();
        else a.currentTime = at;
      }
      await new Promise((r) => later(r)); // lets React catch up
    }
    await new Promise((r) => frame(() => frame(r))); // on the screen
  };
}

/** The parts of a still WebP picture that hold its pixels. */
function pixels(file) {
  const parts = [];
  for (let at = 12; at < file.length;) {
    const size = file.readUInt32LE(at + 4), end = at + 8 + size + (size % 2);
    if (['ALPH', 'VP8 ', 'VP8L'].includes(file.toString('latin1', at, at + 4))) parts.push(file.subarray(at, end));
    at = end;
  }
  return Buffer.concat(parts);
}

const chunk = (name, ...parts) => {
  const data = Buffer.concat(parts), head = Buffer.alloc(8);
  head.write(name, 'latin1');
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data, Buffer.alloc(data.length % 2)]);
};
const uint24 = (n) => Buffer.from([n & 255, (n >> 8) & 255, (n >> 16) & 255]);

/** Puts still WebP pictures one after the other. Each may cover only a part of the whole; x and y must be even. */
export function animatedWebp(width, height, frames) {
  const body = Buffer.concat([
    chunk('VP8X', Buffer.from([0x12, 0, 0, 0]), uint24(width - 1), uint24(height - 1)), // moving, and see-through in places
    chunk('ANIM', Buffer.alloc(6)), // forever
    ...frames.map((f) => chunk('ANMF', uint24(f.x / 2), uint24(f.y / 2), uint24(f.width - 1), uint24(f.height - 1), uint24(f.duration), Buffer.from([2]), pixels(f.data))),
  ]);
  return chunk('RIFF', Buffer.from('WEBP'), body);
}
