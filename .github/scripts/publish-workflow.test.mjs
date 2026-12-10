import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(join(root, 'scripts', 'package.json'));
const { parse } = require('yaml');
const source = readFileSync(join(root, '.github', 'workflows', 'publish.yml'), 'utf8');
const workflow = parse(source);
const bash = process.platform === 'win32' && existsSync('C:\\Program Files\\Git\\bin\\bash.exe')
  ? 'C:\\Program Files\\Git\\bin\\bash.exe' : 'bash';

function contract(doc) {
  assert.equal(doc.name, 'Publish to npm');
  assert.deepEqual(doc.on.release.types, ['published']);
  assert.ok(doc.on.workflow_dispatch.inputs.tag.required);
  assert.equal(doc.permissions.contents, 'read');
  assert.equal(doc.permissions['id-token'], 'write');
  assert.equal(doc.jobs.publish.if, undefined);
  assert.doesNotMatch(source, /NPM_TOKEN|NODE_AUTH_TOKEN/);
  const steps = doc.jobs.publish.steps;
  const select = steps.findIndex(step => step.id === 'select');
  const checkout = steps.findIndex(step => step.uses?.startsWith('actions/checkout@'));
  const verify = steps.findIndex(step => step.id === 'package');
  assert.ok(select >= 0 && select < checkout && checkout < verify, 'selector, checkout, verifier ordering');
  assert.equal(steps[checkout].with.ref, '${{ steps.select.outputs.ref }}');
  assert.equal(steps[verify].env.TAG, '${{ steps.select.outputs.tag }}');
  assert.deepEqual(steps[select].env, {
    EVENT_NAME: '${{ github.event_name }}',
    RELEASE_TAG: '${{ github.event.release.tag_name }}',
    INPUT_TAG: '${{ inputs.tag }}',
  });
  for (const [index, step] of steps.entries()) {
    if (/npm (?:install|ci|run build|test|publish)\b/.test(step.run ?? '')) {
      assert.ok(index > verify, `${step.name} must follow verification`);
    }
  }
  const setup = steps.find(step => step.uses?.startsWith('actions/setup-node@'));
  assert.equal(setup.with['node-version'], '22.14.0');
  const npmSetup = steps.find(step => step.name === 'Use npm with trusted publishing support');
  assert.match(npmSetup.run, /npm install --global npm@11\.5\.1\b/);
  assert.match(npmSetup.run, /test "\$\(npm --version\)" = "11\.5\.1"/);
  const npmCheck = steps.find(step => step.id === 'npm');
  assert.ok(npmCheck.run.includes('${{ steps.package.outputs.name }}@${{ steps.package.outputs.version }}'));
  const publish = steps.find(step => step.name === 'Publish package');
  assert.equal(publish.if, "steps.npm.outputs.published == 'false'");
  assert.equal(publish.run, 'npm publish --access public');
  return { select: steps[select], checkout: steps[checkout], verify: steps[verify] };
}

function run(command, args, cwd, env = {}) {
  const result = spawnSync(command, args, {
    cwd, encoding: 'utf8', env: { ...process.env, ...env },
  });
  assert.ifError(result.error);
  return result;
}

function git(cwd, ...args) {
  const result = run('git', args, cwd);
  assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout.trim();
}

function shellPath(path) {
  return process.platform === 'win32'
    ? path.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, drive) => `/${drive.toLowerCase()}`)
    : path;
}

function execute(script, cwd, env, output) {
  writeFileSync(output, '');
  const result = run(bash, ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script], cwd, {
    ...env, GITHUB_OUTPUT: shellPath(output),
  });
  const values = Object.fromEntries(readFileSync(output, 'utf8').trim().split(/\r?\n/)
    .filter(Boolean).map(line => {
      const equals = line.indexOf('=');
      return [line.slice(0, equals), line.slice(equals + 1)];
    }));
  return { ...result, values };
}

function resolveBinding(binding, context) {
  const match = /^\$\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}$/.exec(binding);
  assert.ok(match, `Unsupported workflow binding: ${binding}`);
  const value = match[1].split('.').reduce((value, key) => value?.[key], context);
  assert.notEqual(value, undefined, `Unresolved workflow binding: ${binding}`);
  return value;
}

test('real publish workflow retains its source and publishing contract', () => {
  contract(workflow);
});

test('critical wiring mutations of the real workflow are rejected', () => {
  for (const mutate of [
    doc => { doc.jobs.publish.steps.find(s => s.uses?.startsWith('actions/checkout@')).with.ref = '${{ github.ref }}'; },
    doc => { doc.jobs.publish.steps.find(s => s.id === 'package').env.TAG = '${{ inputs.tag }}'; },
    doc => { const steps = doc.jobs.publish.steps; steps.unshift(steps.splice(steps.findIndex(s => s.id === 'package'), 1)[0]); },
    doc => { doc.jobs.publish.steps.find(s => s.id === 'npm').run = 'npm view wrong'; },
    doc => { doc.jobs.publish.steps.find(s => s.name === 'Publish package').if = 'always()'; },
  ]) {
    const changed = structuredClone(workflow);
    mutate(changed);
    assert.throws(() => contract(changed), 'mutation must fail the real workflow contract');
  }
});

test('actual selector and verifier bind checkout to the selected tag commit', () => {
  const { select, checkout, verify } = contract(workflow);
  const fixture = mkdtempSync(join(root, '.publish-workflow-test-'));
  try {
    const origin = join(fixture, 'origin');
    const clone = join(fixture, 'checkout');
    git(fixture, 'init', '-b', 'fixture', origin);
    git(origin, 'config', 'user.name', 'Fixture');
    git(origin, 'config', 'user.email', 'fixture@example.invalid');
    writeFileSync(join(origin, 'package.json'), JSON.stringify({ name: 'fixture', version: '1.2.3' }));
    git(origin, 'add', 'package.json');
    git(origin, 'commit', '-m', 'tagged');
    const tagged = git(origin, 'rev-parse', 'HEAD');
    git(origin, 'tag', 'v1.2.3');
    git(origin, 'tag', 'v1.2.4');
    git(origin, 'tag', 'v1.2.5', git(origin, 'rev-parse', 'HEAD^{tree}'));
    writeFileSync(join(origin, 'package.json'), JSON.stringify({ name: 'fixture', version: '1.2.3-annotated' }));
    git(origin, 'add', 'package.json');
    git(origin, 'commit', '-m', 'annotated version');
    const annotated = git(origin, 'rev-parse', 'HEAD');
    git(origin, 'tag', '-a', 'v1.2.3-annotated', '-m', 'annotated');
    writeFileSync(join(origin, 'package.json'), JSON.stringify({ name: 'fixture', version: '1.2.3' }));
    writeFileSync(join(origin, 'different.txt'), 'different commit, same package version');
    git(origin, 'add', 'package.json', 'different.txt');
    git(origin, 'commit', '-m', 'branch');
    const branch = git(origin, 'rev-parse', 'HEAD');
    assert.notEqual(tagged, branch);
    git(fixture, 'clone', origin, clone);
    const output = join(fixture, 'output');

    function selectTag(event, release, input) {
      const context = { github: { event_name: event, event: { release: { tag_name: release } } }, inputs: { tag: input } };
      const env = Object.fromEntries(Object.entries(select.env).map(([key, binding]) => [key, resolveBinding(binding, context)]));
      return execute(select.run, clone, env, output);
    }
    function verifyTag(selected) {
      const context = { steps: { select: { outputs: selected } } };
      const env = Object.fromEntries(Object.entries(verify.env).map(([key, binding]) => [key, resolveBinding(binding, context)]));
      return execute(verify.run, clone, env, output);
    }
    function selectedCheckout(selected) {
      const ref = resolveBinding(checkout.with.ref, { steps: { select: { outputs: selected } } });
      git(clone, 'checkout', '--detach', ref);
    }
    for (const [event, release, input, expected] of [
      ['release', 'v1.2.3', 'v9.9.9', 'v1.2.3'],
      ['workflow_dispatch', 'v9.9.9', 'v1.2.3-annotated', 'v1.2.3-annotated'],
    ]) {
      const selected = selectTag(event, release, input);
      assert.equal(selected.status, 0, selected.stderr);
      assert.deepEqual(selected.values, { tag: expected, ref: `refs/tags/${expected}` });
      selectedCheckout(selected.values);
      assert.equal(git(clone, 'rev-parse', 'HEAD'), expected.endsWith('-annotated') ? annotated : tagged);
      const result = verifyTag(selected.values);
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(result.values, { name: 'fixture', version: expected.slice(1) });
    }
    // The branch mismatch must fail even when both package versions match.
    git(clone, 'checkout', '--force', '--detach', branch);
    assert.equal(JSON.parse(readFileSync(join(clone, 'package.json'), 'utf8')).version, '1.2.3');
    const selected = selectTag('workflow_dispatch', 'v9.9.9', 'v1.2.3');
    const wrongCommit = verifyTag(selected.values);
    assert.notEqual(wrongCommit.status, 0);
    assert.match(wrongCommit.stderr, /Checkout HEAD does not match tag v1\.2\.3/);

    for (const bad of ['', '1.2.3', 'v1.2', 'v1.2.3-01', 'v1.2.3..bad', 'v1.2.3 bad']) {
      const result = selectTag('workflow_dispatch', 'v1.2.3', bad);
      assert.notEqual(result.status, 0, `invalid tag ${bad}`);
      assert.match(result.stderr, /Invalid release tag/);
    }
    for (const [tag, message] of [
      ['v9.9.9', /couldn't find remote ref/i],
      ['v1.2.5', /expected commit|Needed a single revision/i],
      ['v1.2.4', /does not match package\.json version/],
    ]) {
      const result = selectTag('workflow_dispatch', '', tag);
      assert.equal(result.status, 0, result.stderr);
      if (tag !== 'v1.2.4') {
        const ref = resolveBinding(checkout.with.ref, { steps: { select: { outputs: result.values } } });
        const failedCheckout = run('git', ['checkout', '--detach', ref], clone);
        assert.notEqual(failedCheckout.status, 0, `checkout must reject ${tag}`);
      }
      if (tag === 'v1.2.4') selectedCheckout(result.values);
      const verified = verifyTag(result.values);
      assert.notEqual(verified.status, 0, tag);
      assert.match(verified.stderr, message);
    }
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});
