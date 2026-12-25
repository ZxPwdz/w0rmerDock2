import { describe, expect, test, vi } from 'vitest';
import type { SystemReading } from '../bridge/host';

vi.mock('../bridge/host', () => ({ host: { on: () => {}, call: () => {} } }));
const { bytes, follow, getReadings, graph, LENGTH, roof, speed } = await import('./readings');

const KB = 1024, MB = 1024 * KB, GB = 1024 * MB;
const reading = (more: Partial<SystemReading> = {}): SystemReading => ({ cpu: 10, gpu: 20, memory: 30, memoryUsed: 1, memoryTotal: 2, ...more } as SystemReading);
const after = (...readings: SystemReading[]) => readings.reduce((past, r) => follow(past, r), getReadings().past);

describe('what is kept of the readings', () => {
  test('the last couple of minutes, the newest one at the end', () => {
    const past = after(...Array.from({ length: 200 }, (_, i) => reading({ cpu: i })));
    expect(past.cpu).toHaveLength(LENGTH);
    expect(past.cpu.at(-1)).toBe(199);
  });

  test('what a PC never reports stays empty, whichever way it is left out', () => {
    expect(after(reading({ gpu: undefined }), reading({ gpu: null as never })).gpu).toEqual([]);
  });

  test('a single value that is missing leaves a gap', () => expect(after(reading(), reading({ gpu: undefined }), reading()).gpu).toEqual([20, null, 20]));

  test('the time nobody looked is a gap, and after a long one only the new reading is left', () => {
    const past = after(reading(), reading());
    expect(follow(past, reading({ cpu: 50 }), 2).cpu).toEqual([10, 10, null, null, 50]);
    const much = follow(past, reading({ cpu: 50 }), 1_000_000).cpu;
    expect(much).toHaveLength(LENGTH);
    expect(much.filter((v) => v !== null)).toEqual([50]);
  });
});

describe('the graphs', () => {
  test('nothing at all without readings', () => expect(graph([], 100, 140, 46)).toEqual({ line: '', area: '' }));

  test('the newest reading is at the right end, 0 at the bottom and the most at the top', () => {
    expect(graph([0, 100], 100, 118, 46).line).toBe('M116 45L118 1');
    expect(graph([0, 100], 100, 118, 46).area).toBe('M116 45L118 1V46H116Z');
  });

  test('a single reading can already be seen', () => expect(graph([50], 100, 118, 46).line).toBe('M116 23L118 23'));

  test('a gap divides it, and nothing is drawn across', () => {
    const { line, area } = graph([10, 10, null, null, 20, 20], 100, 118, 46);
    expect(line.match(/M/g)).toHaveLength(2);
    expect(area.match(/Z/g)).toHaveLength(2);
    expect(line.match(/M(\d+)/g)).toEqual(['M108', 'M116']);
  });

  test('it never leaves its box, whatever the readings', () => {
    const heights = graph([-20, 500, 0, 99, 1000, 3], 100, 118, 46).line.match(/[\d.]+/g)!.map(Number).filter((_, i) => i % 2);
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(1);
    expect(Math.max(...heights)).toBeLessThanOrEqual(45);
  });

  test('those of the network get the scale they need, in doubles, and stay flat while it only whispers', () => {
    expect(roof([])).toBe(64 * KB);
    expect(roof([500, null, 3 * KB])).toBe(64 * KB);
    expect(roof([3 * MB, 100])).toBe(4 * MB);
    expect(roof([4 * MB])).toBe(4 * MB);
  });
});

describe('in words', () => {
  test('sizes', () => {
    expect(bytes(15.44 * GB)).toEqual(['15', 'GB']);
    expect(bytes(8.04 * GB)).toEqual(['8.0', 'GB']);
    expect(bytes(9.97 * GB)).toEqual(['10', 'GB']);
    expect(bytes(931.5 * GB)).toEqual(['932', 'GB']);
    expect(bytes(1863 * GB)).toEqual(['1.82', 'TB']);
    expect(bytes(18_600 * GB)).toEqual(['18.2', 'TB']);
    expect(bytes(0)).toEqual(['0.0', 'GB']);
  });

  test('speeds', () => {
    expect(speed(0)).toEqual(['0', 'KB/s']);
    expect(speed(999 * KB)).toEqual(['999', 'KB/s']);
    expect(speed(999.7 * KB)).toEqual(['1.0', 'MB/s']);
    expect(speed(2.46 * MB)).toEqual(['2.5', 'MB/s']);
    expect(speed(118 * MB)).toEqual(['118', 'MB/s']);
  });
});
