// Nothing may be drawn where the dock has no window: every look that comes with the dock.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { useDock } from './setup.mjs';

const dock = useDock();
const { centre, click, setUp, staysInside, still } = dock;

const themes = resolve(import.meta.dirname, '../../themes');
const looks = readdirSync(themes).map((file) => JSON.parse(readFileSync(resolve(themes, file), 'utf8')));

for (const look of looks) {
  test(`${look.name} stays inside its window`, async () => {
    await setUp({ theme: look.id });
    await staysInside('at rest');
    const { x, y } = await centre('beta');
    await dock.page.move(x, y);
    await still();
    await staysInside('hovered');
    await click('tools');
    await staysInside('with a folder open');
  });
}

test('nothing went wrong behind the scenes', () => assert.deepEqual(dock.page.problems, []));
