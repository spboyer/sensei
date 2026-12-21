import { readFileSync } from 'node:fs';

const { suppressions } = JSON.parse(readFileSync(new URL('./knip-exceptions.json', import.meta.url), 'utf8'));

for (const [path, groups] of Object.entries(suppressions)) {
  for (const [issue, symbols] of Object.entries(groups)) {
    for (const [symbol, { reason }] of Object.entries(symbols)) {
      if (typeof reason !== 'string' || !reason.trim()) {
        throw new Error(`Missing reason for ${issue} exception: ${path}#${symbol}`);
      }
    }
  }
}

export default {
  entry: ['scripts/src/**/*.test.ts'],
  project: ['scripts/src/**/*.ts'],
  include: ['files', 'exports', 'types', 'nsExports', 'nsTypes'],
};
