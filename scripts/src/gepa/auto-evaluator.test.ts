import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const python = ['python', 'python3'].find(command =>
  spawnSync(command, ['--version'], { timeout: 5000 }).status === 0
);

test('GEPA score-only Python tests', { timeout: 250_000 }, ({ skip }) => {
  if (!python) {
    skip();
    return;
  }
  const result = spawnSync(python, ['-B', '-m', 'unittest', 'test_auto_evaluator.py'], {
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    encoding: 'utf8',
    timeout: 240_000,
  });
  if (result.error) {
    throw result.error;
  }
  expect(result.status, result.stdout + result.stderr).toBe(0);
});
