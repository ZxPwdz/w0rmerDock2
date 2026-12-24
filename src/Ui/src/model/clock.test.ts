import { expect, it, vi } from 'vitest';
import { timeOf } from './clock';

vi.mock('../bridge/host', () => ({ host: { on() {} } })); // there is no page here for it to talk to

const at = (hours: number, minutes: number, hours24: boolean) => { const t = timeOf(new Date(2026, 0, 1, hours, minutes), hours24); return `${t.hours}:${t.minutes} ${t.half}`; };

it('tells the time in the way Windows is set to', () => {
  expect([at(9, 5, true), at(21, 30, true), at(0, 0, true)]).toEqual(['09:05 AM', '21:30 PM', '00:00 AM']);
  expect([at(9, 5, false), at(21, 30, false), at(0, 0, false), at(12, 1, false)]).toEqual(['9:05 AM', '9:30 PM', '12:00 AM', '12:01 PM']);
});
