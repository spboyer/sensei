import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { checkImportBoundary } from './import-boundary.mjs';

const coreStubs = {
  'scripts/package.json': '{ "type": "module" }\n',
  'scripts/src/errors.ts': 'export const errors = 1;\n',
  'scripts/src/evidence.ts': 'export const evidence = 1;\n',
  'scripts/src/paths.ts': 'export const paths = 1;\n',
  'scripts/src/host-profiles.ts': "import { evidence } from './evidence.js';\nexport const host = evidence;\n",
  'scripts/src/repository-analysis.ts': "export { evidence } from './evidence.js';\nexport type { Paths } from './evals/types.js';\n",
  'scripts/src/evals/types.ts': 'export type Paths = string;\n',
  'scripts/src/tokens/commands/utils.ts': 'export const helper = 1;\n',
  'scripts/src/shared.ts': "export { evidence as shared } from './evidence.js';\n",
  'scripts/src/facade.ts': "export * from './tokens/commands/utils.js';\n",
  'scripts/src/cycle-a.ts': "export * from './cycle-b.js';\n",
  'scripts/src/cycle-b.ts': "export * from './cycle-a.js';\nexport * from './facade.js';\n",
  'scripts/src/tokens/commands/check.ts': "import { evidence } from '../../evidence.js';\nexport * from '../../paths.js';\nexport const check = evidence;\n",
};

function fixture(t, files) {
  const root = mkdtempSync(join(tmpdir(), 'sensei-import-boundary-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [path, source] of Object.entries({ ...coreStubs, ...files })) {
    mkdirSync(join(root, dirname(path)), { recursive: true });
    writeFileSync(join(root, path), source);
  }
  return root;
}

test('allows core-to-core and command-to-core imports, re-exports and dynamic imports', t => {
  const root = fixture(t, {
    'scripts/src/evals/evaluate.ts': "import { paths } from '../paths.js';\nimport { shared } from '../shared.js';\nexport const load = () => import('../evidence.js');\nexport { paths, shared };\n",
    'scripts/src/evals/view.tsx': "export { paths } from '../paths.js';\n",
  });
  assert.deepEqual(checkImportBoundary(root), []);
});

test('rejects every form of core-to-command dependency with file and import diagnostics', t => {
  const root = fixture(t, {
    'scripts/src/evals/evaluate.ts': [
      "import { helper } from '../tokens/commands/utils.js';",
      "import type { Missing } from '../tokens/commands/missing.js';",
      "export * from '../tokens/commands/check.js';",
      "export const load = () => import('../tokens/commands/utils.js');",
      "export type Lazy = typeof import('../tokens/commands/utils.js');",
      'export const dynamic = (name: string) => import(name);',
      'export { helper };',
      'export type { Missing };',
    ].join('\n'),
    'scripts/src/evidence.ts': "export { helper as evidence } from './tokens/commands';\n",
    'scripts/src/evals/view.tsx': "export { helper } from '../facade.js';\n",
    'scripts/src/paths.ts': "export * from './cycle-a.js';\n",
    'scripts/src/errors.ts': "import './loader.js';\n",
    'scripts/src/loader.ts': "export const load = (name: string) => import(name);\n",
  });
  assert.deepEqual(checkImportBoundary(root), [
    "scripts/src/errors.ts:1:1: core module reaches a non-literal module specifier through './loader.js' (scripts/src/loader.ts:1:39); use a string literal so the boundary can be checked",
    "scripts/src/evals/evaluate.ts:1:1: core module imports CLI command implementation '../tokens/commands/utils.js' (scripts/src/tokens/commands/utils.ts); move the shared code into a core module under scripts/src instead",
    "scripts/src/evals/evaluate.ts:2:1: core module imports CLI command implementation '../tokens/commands/missing.js' (scripts/src/tokens/commands/missing.js); move the shared code into a core module under scripts/src instead",
    "scripts/src/evals/evaluate.ts:3:1: core module imports CLI command implementation '../tokens/commands/check.js' (scripts/src/tokens/commands/check.ts); move the shared code into a core module under scripts/src instead",
    "scripts/src/evals/evaluate.ts:4:27: core module imports CLI command implementation '../tokens/commands/utils.js' (scripts/src/tokens/commands/utils.ts); move the shared code into a core module under scripts/src instead",
    "scripts/src/evals/evaluate.ts:5:20: core module imports CLI command implementation '../tokens/commands/utils.js' (scripts/src/tokens/commands/utils.ts); move the shared code into a core module under scripts/src instead",
    'scripts/src/evals/evaluate.ts:6:42: core module uses a non-literal module specifier; use a string literal so the boundary can be checked',
    "scripts/src/evals/view.tsx:1:1: core module reaches CLI command implementation through '../facade.js' (scripts/src/facade.ts -> scripts/src/tokens/commands/utils.ts); move the shared code into a core module under scripts/src instead",
    "scripts/src/evidence.ts:1:1: core module imports CLI command implementation './tokens/commands' (scripts/src/tokens/commands); move the shared code into a core module under scripts/src instead",
    "scripts/src/paths.ts:1:1: core module reaches CLI command implementation through './cycle-a.js' (scripts/src/cycle-a.ts -> scripts/src/cycle-b.ts -> scripts/src/facade.ts -> scripts/src/tokens/commands/utils.ts); move the shared code into a core module under scripts/src instead",
  ]);
});

test('reports configured core modules that no longer exist', t => {
  const root = fixture(t, {});
  rmSync(join(root, 'scripts/src/host-profiles.ts'));
  assert.deepEqual(checkImportBoundary(root), [
    'scripts/src/host-profiles.ts: configured core module is missing; update CORE_FILES in .github/scripts/import-boundary.mjs',
  ]);
});
