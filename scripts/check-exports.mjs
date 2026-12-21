import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Knip compares canonical source paths to the workspace path, which can be an 8.3 alias on Windows.
const cwd = realpathSync.native(new URL('../', import.meta.url));
const cli = fileURLToPath(new URL('./node_modules/knip/bin/knip.js', import.meta.url));
const result = spawnSync(process.execPath, [
  cli, '--config', 'scripts/knip.config.js', '--tsConfig', 'scripts/tsconfig.json',
  '--use-tsconfig-files', '--suppressions-location', 'scripts/knip-exceptions.json', '--check-suppressions',
], { cwd, stdio: 'inherit' });

if (result.error) throw result.error;
if (result.status === null) throw new Error(`Knip terminated by ${result.signal}`);
process.exitCode = result.status;
