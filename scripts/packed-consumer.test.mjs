import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync,
  readdirSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync
} from 'node:fs';
import { delimiter, dirname, isAbsolute, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { test } from 'node:test';

const root = fileURLToPath(new URL('../', import.meta.url));
const npmCli = process.env.npm_execpath || [
  ...process.env.PATH.split(delimiter).flatMap(path => [
    join(path, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    join(path, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    join(path, 'npm')
  ]),
].find(path => {
  if (!existsSync(path)) return false;
  return realpathSync(path).endsWith('npm-cli.js');
});
assert.ok(npmCli, 'npm JavaScript CLI not found; run with npm or put npm on PATH');

function run(command, args, cwd, env = process.env) {
  const result = spawnSync(command, args, { cwd, env, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  assert.ifError(result.error);
  return result;
}

function successful(result, step = 'subprocess') {
  assert.equal(result.status, 0, `${step}:\n${result.stdout}\n${result.stderr}`);
  return result.stdout;
}

function checkoutFiles() {
  const listing = successful(run('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], root));
  return [...new Set(listing.split('\0').filter(Boolean))].filter(name =>
    !name.split('/').some(part => ['.git', 'node_modules', 'dist', 'coverage'].includes(part)));
}

function assertSafeFile(name) {
  const base = name.split('/').at(-1);
  assert.ok(!/^\.env(?:\.|$)/.test(base) || ['.env.example', '.env.sample', '.env.template'].includes(base),
    `refusing to read sensitive environment file ${name}`);
}

function sourceSnapshot() {
  const status = successful(run('git', ['status', '--porcelain=v1', '-z', '--untracked-files=all'], root));
  const checkout = checkoutFiles().filter(name => existsSync(join(root, name))).map(name => {
    assertSafeFile(name);
    const path = join(root, name);
    const stat = lstatSync(path);
    const data = stat.isSymbolicLink() ? readlinkSync(path) : stat.isFile() ? readFileSync(path) : '';
    return [name, createHash('sha256').update(data).digest('hex')];
  });
  const dist = join(root, 'scripts', 'dist');
  const files = [];
  function visit(path) {
    if (!existsSync(path)) return;
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const child = join(path, entry.name);
      if (entry.isDirectory()) visit(child);
      else files.push([relative(dist, child), createHash('sha256').update(readFileSync(child)).digest('hex')]);
    }
  }
  visit(dist);
  return { status, checkout, files: files.sort((a, b) => a[0].localeCompare(b[0])) };
}

function withWorkspace(callback) {
  const parent = join(root, 'tmp');
  const hadParent = existsSync(parent);
  mkdirSync(parent, { recursive: true });
  const workspace = mkdtempSync(join(parent, 'packed-consumer-'));
  try {
    return callback(workspace);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
    if (!hadParent && readdirSync(parent).length === 0) rmSync(parent, { recursive: true });
  }
}

function copyCheckout(destination) {
  for (const name of checkoutFiles()) {
    assertSafeFile(name);
    const source = join(root, name);
    if (!existsSync(source)) continue;
    const target = join(destination, name);
    mkdirSync(dirname(target), { recursive: true });
    const stat = lstatSync(source);
    if (stat.isSymbolicLink()) {
      const link = readlinkSync(source);
      assert.ok(!isAbsolute(link), `absolute symlink cannot be isolated: ${name}`);
      const resolved = relative(root, realpathSync(source));
      assert.ok(resolved !== '..' && !resolved.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`),
        `symlink escapes checkout: ${name}`);
      symlinkSync(link, target);
    }
    else if (stat.isFile()) copyFileSync(source, target);
  }
}

function archiveFiles(tarball) {
  const data = gunzipSync(readFileSync(tarball));
  const names = [];
  for (let offset = 0; offset + 512 <= data.length;) {
    const header = data.subarray(offset, offset + 512);
    if (header.every(byte => byte === 0)) break;
    const text = (start, length) => header.subarray(start, start + length).toString().replace(/\0.*$/, '');
    const name = [text(345, 155), text(0, 100)].filter(Boolean).join('/');
    const size = parseInt(text(124, 12).trim() || '0', 8);
    assert.ok(Number.isFinite(size), `invalid tar entry ${name}`);
    if (['', '0'].includes(text(156, 1))) names.push(name.replace(/^package\//, ''));
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  return names;
}

function environment(workspace, cache) {
  const env = {};
  for (const key of ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'ComSpec', 'PATHEXT', 'WINDIR']) {
    if (process.env[key]) env[key] = process.env[key];
  }
  return {
    ...env, HOME: workspace, USERPROFILE: workspace,
    npm_config_cache: cache,
    npm_config_registry: 'http://127.0.0.1:9/',
    npm_config_replace_registry_host: 'never',
    npm_config_userconfig: join(workspace, 'empty-user.npmrc'),
    npm_config_globalconfig: join(workspace, 'empty-global.npmrc'),
    npm_config_audit: 'false', npm_config_fund: 'false', npm_config_offline: 'true',
  };
}

function consumerLock(manifest, sourceLock, tarball, integrity) {
  const dependencies = { [manifest.name]: `file:${tarball}` };
  const packages = {
    '': { name: 'packed-consumer', version: '1.0.0', dependencies },
    [`node_modules/${manifest.name}`]: {
      version: manifest.version, resolved: `file:${tarball}`, integrity,
      dependencies: manifest.dependencies, bin: manifest.bin,
    },
  };
  const pending = Object.keys(manifest.dependencies ?? {});
  while (pending.length) {
    const name = pending.pop();
    const key = `node_modules/${name}`;
    if (packages[key]) continue;
    const entry = sourceLock.packages[key];
    assert.ok(entry?.version && entry.resolved && entry.integrity && !entry.dev, `missing locked runtime dependency ${name}`);
    packages[key] = entry;
    pending.push(...Object.keys(entry.dependencies ?? {}));
  }
  return { name: 'packed-consumer', version: '1.0.0', lockfileVersion: 3, requires: true, packages };
}

test('packed npm artifact works as an isolated offline consumer', () => {
  const before = sourceSnapshot();
  try {
    let workspacePath;
    withWorkspace(workspace => {
      workspacePath = workspace;
      const checkout = join(workspace, 'checkout');
      const consumer = join(workspace, 'consumer');
      mkdirSync(checkout);
      mkdirSync(consumer);
      copyCheckout(checkout);
      const cache = successful(run(process.execPath, [npmCli, 'config', 'get', 'cache'], root)).trim();
      const env = environment(workspace, cache);
      const npm = (args, cwd, settings = env) => run(process.execPath, [npmCli, ...args], cwd, settings);
      successful(npm(['ci', '--prefix', 'scripts', '--offline', '--no-audit', '--fund=false'], checkout), 'offline source install');
      const pack = JSON.parse(successful(npm(['pack', '--json', '--offline'], checkout), 'offline pack'))[0];
      const tarball = join(checkout, pack.filename);
      const manifest = JSON.parse(readFileSync(join(checkout, 'package.json'), 'utf8'));
      const sourceLock = JSON.parse(readFileSync(join(checkout, 'scripts', 'package-lock.json'), 'utf8'));
      const inventory = archiveFiles(tarball);
      const required = ['package.json', 'README.md', 'LICENSE.txt', 'action.yml', manifest.bin.sensei];
      for (const target of Object.values(manifest.exports)) {
        if (typeof target === 'string') required.push(target.replace(/^\.\//, ''));
        else required.push(...Object.values(target).map(path => path.replace(/^\.\//, '')));
      }
      for (const file of required) assert.ok(inventory.includes(file), `tarball missing ${file}`);
      for (const file of inventory) {
        assert.doesNotMatch(file, /(^|\/)(src|node_modules|tests?)(\/|$)|(?:^|\/)[^/]*\.test\.[^/]+$/, `unexpected tarball file ${file}`);
      }
      assert.equal(pack.integrity, `sha512-${createHash('sha512').update(readFileSync(tarball)).digest('base64')}`);

      const lock = consumerLock(manifest, sourceLock, tarball, pack.integrity);
      writeFileSync(join(consumer, 'package.json'), JSON.stringify({
        name: 'packed-consumer', version: '1.0.0', private: true, type: 'module', dependencies: lock.packages[''].dependencies,
      }));
      writeFileSync(join(consumer, 'package-lock.json'), JSON.stringify(lock));
      const install = ['ci', '--offline', '--ignore-scripts', '--no-audit', '--fund=false'];
      const cold = npm(install, consumer, environment(workspace, join(workspace, 'empty-cache')));
      assert.notEqual(cold.status, 0, 'install unexpectedly succeeded with an empty cache');
      assert.match(`${cold.stdout}\n${cold.stderr}`, /ENOTCACHED|cache mode is 'only-if-cached'/i);
      successful(npm(install, consumer), 'offline packed consumer install');

      const skill = join(consumer, 'example-skill');
      mkdirSync(skill);
      const content = '---\nname: example-skill\ndescription: "Analyze examples for users."\n---\n\n# Example\n\nAnalyze examples.\n';
      writeFileSync(join(skill, 'SKILL.md'), content);
      const installed = join(consumer, 'node_modules', ...manifest.name.split('/'));
      const cli = join(installed, manifest.bin.sensei);
      const launcher = join(consumer, 'node_modules', '.bin', process.platform === 'win32' ? 'sensei.cmd' : 'sensei');
      assert.ok(existsSync(launcher));
      assert.ok(realpathSync(cli).startsWith(realpathSync(installed) + '\\') ||
        realpathSync(cli).startsWith(realpathSync(installed) + '/'), 'CLI resolved outside consumer package');
      if (process.platform === 'win32') {
        assert.ok(readFileSync(launcher, 'utf8').includes(manifest.bin.sensei.replaceAll('/', '\\')),
          'Windows launcher does not reference the package bin target');
      } else {
        assert.equal(realpathSync(launcher), realpathSync(cli));
      }
      const invoke = (...args) => npm(['exec', '--offline', '--no', '--', 'sensei', ...args], consumer, env);
      const json = (...args) => JSON.parse(successful(invoke(...args, '--format=json')));
      const count = json('count', 'example-skill');
      assert.equal(count.totalFiles, 1);
      assert.ok(count.files['example-skill/SKILL.md'].tokens > 0);
      const check = json('check', 'example-skill');
      assert.equal(check.totalFiles, 1);
      assert.equal(check.exceededCount, 0);
      assert.equal(check.results[0].file, 'example-skill/SKILL.md');
      assert.equal(check.results[0].exceeded, false);
      const score = json('score', 'example-skill');
      assert.ok(score.specChecks.some(check => check.name === 'spec-name' && check.status === 'ok'));
      assert.ok(score.checks.length > 0);
      assert.ok(score.profiles.length > 0);
      const analysis = json('analyze', 'example-skill', '--root', consumer);
      assert.ok(analysis.graph.resources.some(resource => resource.path.endsWith('SKILL.md') && resource.kind === 'skill'));
      assert.ok(Array.isArray(analysis.findings));
      assert.ok(analysis.profiles.length > 0);
      const invalid = invoke('count', 'missing-skill');
      assert.notEqual(invalid.status, 0);
      assert.match(invalid.stderr, /Path not found: missing-skill/);

      if (process.platform === 'win32') {
        const original = readFileSync(launcher, 'utf8');
        const target = manifest.bin.sensei.replaceAll('/', '\\');
        assert.ok(original.includes(target));
        writeFileSync(launcher, original.replaceAll(target, 'nonexistent-sensei-target.js'));
      } else {
        const target = realpathSync(launcher);
        const original = readFileSync(target, 'utf8');
        assert.ok(original.startsWith('#!/usr/bin/env node'));
        writeFileSync(target, original.replace('#!/usr/bin/env node', '#!/nonexistent/sensei-node'));
      }
      const damaged = invoke('count', 'example-skill', '--format=json');
      assert.notEqual(damaged.status, 0, 'damaged launcher unexpectedly succeeded');
      assert.doesNotMatch(damaged.stdout, /"totalFiles"/);

      const probe = `
        import assert from 'node:assert/strict';
        import { realpathSync, readFileSync, existsSync } from 'node:fs';
        import { fileURLToPath } from 'node:url';
        import { join, sep } from 'node:path';
        import { createRequire } from 'node:module';
        import * as rootApi from '@spboyer/sensei';
        import * as score from '@spboyer/sensei/score';
        import * as parse from '@spboyer/sensei/parse';
        import * as checks from '@spboyer/sensei/checks';
        import * as analyze from '@spboyer/sensei/analyze';
        import metadata from '@spboyer/sensei/package.json' with { type: 'json' };
        const packageRoot = realpathSync(${JSON.stringify(installed)});
        const consumerRoot = realpathSync(process.cwd());
        for (const entry of ['', '/score', '/parse', '/checks', '/analyze', '/package.json']) {
          const path = realpathSync(fileURLToPath(import.meta.resolve('@spboyer/sensei' + entry)));
          assert.ok(path.startsWith(packageRoot + sep), path);
        }
        assert.equal(metadata.version, ${JSON.stringify(manifest.version)});
        const packageRequire = createRequire(join(packageRoot, 'scripts', 'dist', 'score.js'));
        for (const dependency of Object.keys(metadata.dependencies)) {
          assert.ok(realpathSync(packageRequire.resolve(dependency)).startsWith(consumerRoot + sep),
            dependency + ' resolved outside the consumer');
        }
        const text = readFileSync('example-skill/SKILL.md', 'utf8');
        assert.equal(parse.parseFrontmatter(text).name, 'example-skill');
        assert.equal(checks.checkNameCompliance('example-skill').status, 'ok');
        assert.deepEqual(rootApi.scoreSkillContent(text), score.scoreSkillContent(text));
        assert.ok(score.scoreSkillContent(text).specChecks.some(c => c.name === 'spec-name' && c.status === 'ok'));
        const report = analyze.analyzeSkillRepository('example-skill', { repositoryRoot: '.' });
        assert.ok(report.graph.resources.some(r => r.kind === 'skill'));
        assert.ok(!existsSync(join(packageRoot, 'scripts', 'src')));
        assert.ok(!existsSync(join('node_modules', 'typescript')));
        assert.ok(!existsSync(join('node_modules', 'vitest')));
      `;
      writeFileSync(join(consumer, 'probe.mjs'), probe);
      successful(run(process.execPath, [join(consumer, 'probe.mjs')], consumer, env));
    });
    assert.equal(existsSync(workspacePath), false, 'successful workspace was not removed');
  } finally {
    assert.deepEqual(sourceSnapshot(), before, 'source status or generated dist changed');
  }
});

test('disposable workspace is removed after an injected failure', () => {
  const before = sourceSnapshot();
  let path;
  assert.throws(() => withWorkspace(workspace => {
    path = workspace;
    writeFileSync(join(workspace, 'failure-marker'), 'fixture');
    throw new Error('injected failure');
  }), /injected failure/);
  assert.equal(existsSync(path), false);
  assert.deepEqual(sourceSnapshot(), before);
});
