import assert from 'node:assert/strict';
import { appendFile, copyFile, cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';

const require = createRequire(import.meta.url);
const repositoryRoot = fileURLToPath(new URL('../', import.meta.url));
const vitestCli = join(dirname(require.resolve('vitest')), 'vitest.mjs');
const packageJson = JSON.parse(await readFile(join(repositoryRoot, 'package.json'), 'utf8'));
const [node, ...contractArgs] = packageJson.scripts.validate.split(' && ').at(-1).split(' ');
assert.equal(node, 'node');
const contracts = [
  'scripts/validation.test.mjs',
  'scripts/package-skill.test.mjs',
  'scripts/packed-consumer.test.mjs',
  '.github/scripts/publish-workflow.test.mjs',
  '.github/scripts/verify-docs-dist.test.mjs',
  'scripts/generate-copilot-plugin.test.mjs',
  '.github/scripts/action-pins.test.mjs',
  '.github/scripts/import-boundary.test.mjs',
];

test('validation contract inventory matches package.json', () => {
  assert.ok(packageJson.scripts.validate.split(' && ').includes('npm run self-check'),
    'package.json validate must invoke the canonical skill self-check');
  assert.equal(contractArgs[0], 'scripts/validate-contracts.mjs', 'package.json validate must invoke the contract runner');
  assert.deepEqual(contractArgs.slice(1), contracts, 'package.json validate contracts must match the test inventory');
});

test('self-check enforces configured budgets and portable frontmatter, not advisories', async () => {
  const root = await mkdtemp(join(tmpdir(), 'sensei-self-check-worktree-'));
  try {
    const fixtureScripts = join(root, 'scripts');
    const nested = join(root, 'references', 'nested');
    const skill = join(root, 'SKILL.md');
    const config = join(root, '.token-limits.json');
    const reference = join(nested, 'guide.md');
    await Promise.all([mkdir(fixtureScripts), mkdir(nested, { recursive: true })]);
    await Promise.all([
      ...['package.json', '.token-limits.json', 'SKILL.md', 'scripts/check-portable-skill.mjs']
        .map(path => copyFile(join(repositoryRoot, path), join(root, path))),
      symlink(join(repositoryRoot, 'scripts', 'src'), join(fixtureScripts, 'src'), 'junction'),
      symlink(join(repositoryRoot, 'scripts', 'node_modules'), join(fixtureScripts, 'node_modules'), 'junction'),
      writeFile(reference, '# Guide\n'),
      writeFile(join(root, 'README.md'), '# Out of scope\n'.repeat(5000)),
    ]);

    const run = () => {
      const result = spawnSync('npm --offline run self-check', { cwd: root, encoding: 'utf8', shell: true });
      assert.ifError(result.error);
      return { ...result, output: `${result.stdout}\n${result.stderr}` };
    };
    const canonical = run();
    assert.equal(canonical.status, 0, canonical.output);
    assert.match(canonical.stdout, /^SKILL\.md\s+\d+\s+5000\s+/m);
    assert.match(canonical.stdout, /^references\/nested\/guide\.md\s+\d+\s+2000\s+/m);
    assert.doesNotMatch(canonical.stdout, /README\.md/);
    assert.match(canonical.stdout, /SKILL\.md passes portable spec checks/);

    await writeFile(skill, '---\nname: sensei\ndescription: Validate skill frontmatter.\n---\n');
    const advisory = run();
    assert.equal(advisory.status, 0, advisory.output);
    assert.match(advisory.stdout, /SKILL\.md advisory \[license-recommendation\]/);
    assert.match(advisory.stdout, /SKILL\.md advisory \[version-recommendation\]/);
    assert.match(advisory.stdout, /SKILL\.md advisory \[cross-model-trigger-format\]/);
    assert.equal(advisory.stderr, '');

    await writeFile(reference, 'word '.repeat(2000));
    const overBudget = run();
    assert.equal(overBudget.status, 1, overBudget.output);
    assert.match(overBudget.stdout, /references\/nested\/guide\.md: \d+ tokens \(\d+ over limit of 2000\)/);
    await writeFile(reference, '# Guide\n');

    for (const [name, description, diagnostic] of [
      ['wrong-skill', 'Validate skill frontmatter.',
        /portable spec error \[spec-dir-match\]: Directory "sensei" does not match skill name "wrong-skill"/],
      ['sensei', 'false', /portable spec error \[spec-frontmatter\]: .*description \(must be a string\)/],
      ['sensei', 'x'.repeat(1025), /portable spec error \[spec-description\]: Description exceeds 1024 char limit/],
    ]) {
      await writeFile(skill, `---\nname: ${name}\ndescription: ${description}\n---\n`);
      const invalid = run();
      assert.equal(invalid.status, 1, invalid.output);
      assert.match(invalid.stderr, diagnostic);
    }
    await copyFile(join(repositoryRoot, 'SKILL.md'), skill);

    const unreadable = join(nested, 'unreadable.md');
    await symlink(join(root, 'missing-target'), unreadable, 'junction');
    const partial = run();
    assert.equal(partial.status, 1, partial.output);
    assert.match(partial.stdout, /scan incomplete \(1 unreadable\)/);
    assert.match(partial.stderr, /Error reading .*unreadable\.md: ENOENT/);
    await rm(unreadable);

    await writeFile(config, '{"defaults":{"SKILL.md":-1}}');
    const invalidConfig = run();
    assert.equal(invalidConfig.status, 1, invalidConfig.output);
    assert.match(invalidConfig.stderr, /Invalid token limits config at .*\.token-limits\.json: defaults\["SKILL\.md"\] must be a finite, non-negative number/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('CI runs canonical validation under both stable job contexts on main PRs', async () => {
  const workflow = parseYaml(await readFile(join(repositoryRoot, '.github/workflows/squad-ci.yml'), 'utf8'));
  const trigger = workflow.on.pull_request;
  assert.ok(trigger.branches.includes('main'));
  assert.equal(trigger.paths, undefined);
  assert.equal(trigger['paths-ignore'], undefined);

  for (const [id, runner, nodeVersion] of [
    ['test', 'ubuntu-latest', '22'],
    ['test-windows', 'windows-latest', '24'],
  ]) {
    const job = workflow.jobs[id];
    assert.ok(job, `missing CI job ${id}`);
    assert.equal(job.name ?? id, id);
    assert.equal(job['runs-on'], runner);
    const setup = job.steps.find(step => step.uses?.startsWith('actions/setup-node@'));
    assert.equal(String(setup?.with?.['node-version']), nodeVersion);
    const install = job.steps.findIndex(step => step.run === 'npm ci --prefix scripts');
    const validate = job.steps.findIndex(step => step.run === 'npm run validate');
    assert.ok(install !== -1 && validate > install, `${id} must install locked dependencies before validating`);
  }
});

async function copyActionPinInputs(root) {
  await mkdir(join(root, '.github', 'scripts'), { recursive: true });
  await Promise.all([
    ...['.github/scripts/action-pins.mjs', 'action.yml'].map(path =>
      copyFile(join(repositoryRoot, path), join(root, path))),
    cp(join(repositoryRoot, '.github', 'workflows'), join(root, '.github', 'workflows'), { recursive: true }),
  ]);
}

test('canonical validation rejects a type error in a nested TypeScript test', async () => {
  const root = await mkdtemp(join(tmpdir(), 'sensei-test-typecheck-'));
  try {
    const fixtureScripts = join(root, 'scripts');
    const source = join(fixtureScripts, 'src');
    const nested = join(source, 'nested');
    await mkdir(nested, { recursive: true });
    await Promise.all([
      ...['package.json', 'scripts/package.json', 'scripts/tsconfig.json', 'scripts/tsconfig.test.json']
        .map(path => copyFile(join(repositoryRoot, path), join(root, path))),
      copyActionPinInputs(root),
      symlink(join(repositoryRoot, 'scripts', 'node_modules'), join(fixtureScripts, 'node_modules'), 'junction'),
      writeFile(join(source, 'value.ts'), 'export const value = 42;\n'),
      writeFile(join(nested, 'type-error.test.ts'), [
        "import { value } from '../value.js';",
        'export const text: string = value;',
      ].join('\n')),
    ]);

    const result = spawnSync('npm run validate', {
      cwd: root, encoding: 'utf8', shell: true,
    });
    const output = `${result.stdout}\n${result.stderr}`;
    assert.equal(result.error, undefined, result.error?.message);
    assert.ok(result.status > 0, output);
    assert.match(output, /^> sensei-scripts@\S+ typecheck:tests$/m, output);
    assert.match(output, /nested[/\\]type-error\.test\.ts\(\d+,\d+\): error TS2322:/, output);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('validation rejects a new unused export without rejecting public or test-only exports', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'sensei-unused-exports-'));
  try {
    const root = join(workspace, 'checkout');
    const alias = join(workspace, 'checkout-alias');
    const fixtureScripts = join(root, 'scripts');
    const source = join(fixtureScripts, 'src');
    await mkdir(fixtureScripts, { recursive: true });
    const manifest = structuredClone(packageJson);
    manifest.exports['./export-gate-fixture'] = {
      types: './scripts/dist/export-gate-public.d.ts',
      import: './scripts/dist/export-gate-public.js',
    };
    manifest.bin['sensei-fixture'] = 'scripts/dist/export-gate-bin.js';
    const exceptions = join(fixtureScripts, 'knip-exceptions.json');
    const implementation = join(source, 'export-gate-internal.mts');
    await Promise.all([
      ...['package.json', 'tsconfig.json', 'tsconfig.test.json', 'check-exports.mjs', 'knip.config.js'].map(path =>
        copyFile(join(repositoryRoot, 'scripts', path), join(fixtureScripts, path))),
      writeFile(join(root, 'package.json'), JSON.stringify(manifest)),
      copyActionPinInputs(root),
      symlink(root, alias, 'junction'),
      symlink(join(repositoryRoot, 'scripts', 'node_modules'), join(fixtureScripts, 'node_modules'), 'junction'),
      cp(join(repositoryRoot, 'scripts', 'src'), source, { recursive: true }),
    ]);
    await Promise.all([
      writeFile(join(source, 'export-gate-public.ts'), "export { publicValue, type PublicType } from './export-gate-internal.mjs';\n"),
      writeFile(join(source, 'export-gate-bin.ts'), 'export const binValue = 1;\n'),
      writeFile(join(source, 'export-gate-internal.test.ts'), [
        "import { expect, it } from 'vitest';",
        "import { testOnlyValue } from './export-gate-internal.mjs';",
        "it('consumes the test-only helper', () => expect(testOnlyValue).toBe(2));",
      ].join('\n')),
      writeFile(implementation, [
        'export interface PublicType { value: number }',
        'export const publicValue = 1;',
        'export const testOnlyValue = 2;',
        'export const approvedUnused = 3;',
        '',
      ].join('\n')),
    ]);
    const writeException = reason => writeFile(exceptions, JSON.stringify({
      version: 1,
      suppressions: { 'scripts/src/export-gate-internal.mts': { exports: { approvedUnused: { reason } } } },
    }));
    await writeException('Fixture for an exact, reviewed exception.');

    const run = command => {
      const result = spawnSync(command, { cwd: alias, encoding: 'utf8', shell: true });
      assert.ifError(result.error);
      return { status: result.status, output: `${result.stdout}\n${result.stderr}` };
    };
    const passed = run('npm --offline --prefix scripts run check:exports');
    assert.equal(passed.status, 0, passed.output);

    await Promise.all([
      appendFile(implementation, 'export const newlyUnused = 4;\nexport type NewlyUnusedType = number;\n'),
      writeFile(join(source, 'export-gate-unreachable.cts'), 'export const orphaned = 5;\n'),
    ]);
    const failed = run('npm --offline run validate');
    assert.equal(failed.status, 1, failed.output);
    assert.match(failed.output, /^> sensei-scripts@\S+ check:exports$/m, failed.output);
    assert.match(failed.output, /^newlyUnused\s+scripts[/\\]src[/\\]export-gate-internal\.mts:\d+:\d+/m, failed.output);
    assert.match(failed.output, /^NewlyUnusedType\s+type\s+scripts[/\\]src[/\\]export-gate-internal\.mts:\d+:\d+/m, failed.output);
    assert.match(failed.output, /^orphaned\s+scripts[/\\]src[/\\]export-gate-unreachable\.cts:\d+:\d+/m, failed.output);
    assert.doesNotMatch(failed.output, /\b(?:publicValue|PublicType|binValue|testOnlyValue|approvedUnused)\b/, failed.output);

    await writeException(' ');
    const unjustified = run('npm --offline --prefix scripts run check:exports');
    assert.notEqual(unjustified.status, 0, unjustified.output);
    assert.match(unjustified.output, /Missing reason for exports exception: scripts\/src\/export-gate-internal\.mts#approvedUnused/);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('production compiler options reject unused locals and parameters', async () => {
  const root = await mkdtemp(join(tmpdir(), 'sensei-unused-typescript-'));
  try {
    const config = join(root, 'tsconfig.json');
    await writeFile(config, JSON.stringify({
      extends: join(repositoryRoot, 'scripts', 'tsconfig.json'),
      compilerOptions: { rootDir: '.', noEmit: true },
      files: ['unused.ts'],
      include: [],
    }));
    await writeFile(join(root, 'unused.ts'), [
      'export function example(unusedParameter: string): void {',
      '  const unusedLocal = 1;',
      '}',
    ].join('\n'));

    const result = spawnSync(process.execPath, [
      require.resolve('typescript/bin/tsc'), '--project', config, '--pretty', 'false',
    ], { encoding: 'utf8' });
    const output = `${result.stdout}\n${result.stderr}`;
    assert.equal(result.error, undefined, result.error?.message);
    assert.notEqual(result.status, 0, output);
    assert.match(output, /unused\.ts\(\d+,\d+\): error TS6133: 'unusedLocal'/);
    assert.match(output, /unused\.ts\(\d+,\d+\): error TS6133: 'unusedParameter'/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

const reviewHeading = 'Direct implementation and review';
const reviewPolicy = [
  'Implement PR changes directly.',
  'Every PR gets exactly one independent agent-run code review from a different model family than the author, in addition to any reviews required by repository rules.',
  'Use `gpt-6.2-sol` for MAI-family authors and `mai-code-2` for non-MAI authors.',
  'The reviewer must not author the revision being reviewed.',
  'Record the actual author and reviewer models in the PR.',
  'If either actual model family is unknown or the reviewer selector was not enforced, the review does not count.',
].join(' ');

function assertReviewPolicy(path, markdown) {
  const section = markdown.split(/^## /m)
    .find(section => section.split(/\r?\n/, 1)[0] === reviewHeading);
  assert.equal(section?.slice(reviewHeading.length).replace(/\s+/g, ' ').trim(), reviewPolicy,
    `${path} must state the direct-implementation and single cross-family review policy`);
}

for (const path of ['AGENTS.md', '.github/copilot-instructions.md']) {
  test(`${path} requires direct implementation and one cross-family review`, async () => {
    const markdown = await readFile(join(repositoryRoot, path), 'utf8');
    assertReviewPolicy(path, markdown);

    for (const [original, replacement] of [
      ['Implement PR changes directly.', 'Delegate PR implementation.'],
      ['gets exactly one', 'gets at least one'],
      ['`gpt-6.2-sol` for MAI-family authors', '`mai-code-2` for MAI-family authors'],
    ]) {
      const weakened = markdown.replace(original, replacement);
      assert.notEqual(weakened, markdown, `negative control did not change ${path}`);
      assert.throws(() => assertReviewPolicy(path, weakened), /single cross-family review policy/);
    }
  });
}

for (const scenario of [
  { name: 'registered tests', content: "import { test } from 'node:test'; test('passes', () => {});", status: 0 },
  { name: 'failing tests', content: "import { test } from 'node:test'; test('fails', () => { throw new Error('controlled failure'); });", status: 1 },
  { name: 'skipped tests', content: "import { test } from 'node:test'; test.skip('skipped', () => {});", status: 1 },
  { name: 'empty suites', content: "import { describe } from 'node:test'; describe('empty suite', () => {});", status: 1 },
  { name: 'missing contracts', missing: true, status: 1 },
  ...contracts.map(empty => ({ name: `empty ${empty}`, empty, content: '', status: 1 })),
]) {
  test(`canonical contract command handles ${scenario.name}`, async () => {
    const root = await mkdtemp(join(tmpdir(), 'sensei-contracts-'));
    try {
      const fixturePaths = await Promise.all(contracts.map(async (contract, index) => {
        const path = join(root, `contract-${index}.test.mjs`);
        if (!scenario.missing) {
          await writeFile(path, scenario.empty && scenario.empty !== contract
            ? "import { test } from 'node:test'; test('passes', () => {});"
            : scenario.content);
        }
        return path;
      }));
      const env = { ...process.env };
      delete env.NODE_TEST_CONTEXT;
      const result = spawnSync(process.execPath, contractArgs.map(arg => {
        const index = contracts.indexOf(arg);
        return index === -1 ? arg : fixturePaths[index];
      }), { cwd: repositoryRoot, encoding: 'utf8', env });
      const output = `${result.stdout}\n${result.stderr}`;

      assert.equal(result.error, undefined, result.error?.message);
      assert.equal(result.status, scenario.status, output);
      if (scenario.empty) {
        assert.match(output, /No passing tests registered/, output);
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
}

test('contract runner fails when no contracts are specified', () => {
  const result = spawnSync(
    process.execPath,
    contractArgs.filter(arg => !contracts.includes(arg)),
    { cwd: repositoryRoot, encoding: 'utf8' }
  );
  assert.equal(result.error, undefined, result.error?.message);
  assert.equal(result.status, 1, `${result.stdout}\n${result.stderr}`);
  assert.match(result.stderr, /Specify at least one Node test contract/);
});

test('Vitest fails when no tests are discovered', async () => {
  const emptyRoot = await mkdtemp(join(tmpdir(), 'sensei-empty-vitest-'));

  try {
    const result = spawnSync(
      process.execPath,
      [vitestCli, 'run', '--root', emptyRoot, '--passWithNoTests=false'],
      { cwd: repositoryRoot, encoding: 'utf8' }
    );
    const output = `${result.stdout}\n${result.stderr}`;

    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 1, output);
    assert.match(output, /No test files found/i);
  } finally {
    await rm(emptyRoot, { recursive: true, force: true });
  }
});

test('Node test runner fails when an expected test file is missing', async () => {
  const emptyRoot = await mkdtemp(join(tmpdir(), 'sensei-missing-node-test-'));

  try {
    const result = spawnSync(
      process.execPath,
      ['--test', join(emptyRoot, 'expected.test.mjs')],
      { cwd: repositoryRoot, encoding: 'utf8' }
    );

    assert.equal(result.error, undefined, result.error?.message);
    assert.notEqual(result.status, 0, `${result.stdout}\n${result.stderr}`);
  } finally {
    await rm(emptyRoot, { recursive: true, force: true });
  }
});
