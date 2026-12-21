import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkActionPins } from './action-pins.mjs';

const sha = '0123456789abcdef0123456789abcdef01234567';
const digest = 'a'.repeat(64);
const workflow = '.github/workflows/pr.yaml';

function fixture(t, files) {
  const root = mkdtempSync(join(tmpdir(), 'sensei-action-pins-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, '.github', 'workflows'), { recursive: true });
  for (const [path, source] of Object.entries(files)) {
    writeFileSync(join(root, path), source);
  }
  return root;
}

test('accepts full action and reusable workflow SHAs, local paths and image digests', t => {
  const root = fixture(t, {
    'action.yml': `runs:
  using: composite
  steps:
    - uses: 'actions/checkout@${sha}' # release
    - { uses: ./local-action }
    - run: 'echo "uses: actions/checkout@v7"'
      shell: bash
`,
    [workflow]: `jobs:
  reusable:
    uses: owner/repo/.github/workflows/reuse.yml@${sha}
  local:
    uses: ./.github/workflows/reuse.yml
  container:
    steps:
      - uses: docker://ghcr.io/owner/tool@sha256:${digest}
      - uses: owner/repo/sub-action@${sha}
        with:
          uses: unrelated-input
`,
  });
  assert.deepEqual(checkActionPins(root), []);
});

test('reports the file, line and reference for mutable or abbreviated refs', t => {
  const root = fixture(t, {
    'action.yml': `runs:
  using: composite
  steps:
    - { 'uses': "actions/checkout@v7" }
`,
    [workflow]: `jobs:
  reusable:
    uses: owner/repo/.github/workflows/reuse.yml@main
  container:
    steps:
      - uses: docker://ghcr.io/owner/tool:latest
      - uses: actions/checkout@${sha.slice(0, 12)}
`,
  });
  assert.deepEqual(checkActionPins(root), [
    'action.yml:4: actions/checkout@v7 must use a full commit SHA or Docker sha256 digest',
    `${workflow}:3: owner/repo/.github/workflows/reuse.yml@main must use a full commit SHA or Docker sha256 digest`,
    `${workflow}:6: docker://ghcr.io/owner/tool:latest must use a full commit SHA or Docker sha256 digest`,
    `${workflow}:7: actions/checkout@${sha.slice(0, 12)} must use a full commit SHA or Docker sha256 digest`,
  ]);
});

test('checks aliased steps and scalar references', t => {
  const root = fixture(t, {
    'action.yml': `runs:
  steps:
    - uses: &ref actions/checkout@v7
    - &step { uses: *ref }
    - *step
`,
  });
  assert.deepEqual(checkActionPins(root), [3, 4, 5].map(line =>
    `action.yml:${line}: actions/checkout@v7 must use a full commit SHA or Docker sha256 digest`));
});

test('rejects a tag substituted for a pin in the real CI workflow', t => {
  const source = readFileSync(new URL('../workflows/squad-ci.yml', import.meta.url), 'utf8');
  const pin = /actions\/checkout@[a-f0-9]{40}/;
  const mutated = source.replace(pin, 'actions/checkout@v7');
  assert.notEqual(mutated, source, 'negative control must replace a real CI pin');
  const line = source.split('\n').findIndex(text => pin.test(text)) + 1;
  const root = fixture(t, { 'action.yml': 'runs: {}', [workflow]: mutated });
  assert.deepEqual(checkActionPins(root), [
    `${workflow}:${line}: actions/checkout@v7 must use a full commit SHA or Docker sha256 digest`,
  ]);
});
