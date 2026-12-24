// Runs all browser tests, with one development server between them: node tests/Ui.E2E/run.mjs
// If each file started and stopped its own, the pages of the others would reload in the middle of a test.
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { startServer } from './setup.mjs';

const files = readdirSync(import.meta.dirname).filter((f) => f.endsWith('.test.mjs')).map((f) => join(import.meta.dirname, f));
const stopServer = await startServer();
// Two browsers at a time: more would slow each other down until things time out.
const tests = spawn(process.execPath, ['--test', '--test-concurrency=2', ...files], { stdio: 'inherit' });
tests.on('exit', (code) => {
  stopServer();
  process.exitCode = code ?? 1;
});
