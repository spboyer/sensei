import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  linkSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { generateCopilotPlugin } from './generate-copilot-plugin.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(repo, 'scripts', 'generate-copilot-plugin.mjs');
const checkedInOutput = path.join(repo, 'plugins', 'sensei');
const resourceFiles = [
  'loop.md', 'configuration.md', 'distribution.md', 'scoring.md', 'examples.md',
  'portability.md', 'mcp-integration.md', 'evaluation.md', 'adapters.md',
  'test-templates/skill-init.md', 'test-templates/jest.md', 'test-templates/pytest.md',
  'test-templates/prompts.md', 'test-templates/waza.md',
];
const expectedPackageFiles = [
  'LICENSE.txt', 'plugin.json', 'skills/sensei/SKILL.md',
  ...resourceFiles.map(name => `skills/sensei/references/${name}`),
].sort();
let nextFixture = 0;

function put(root, name, content) {
  const file = path.join(root, ...name.split('/'));
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
}

function fixture(t) {
  const root = path.join(repo, 'scripts', `.copilot-plugin-contract-${process.pid}-${nextFixture++}`);
  mkdirSync(root);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  put(root, '.github/plugin/marketplace.json', JSON.stringify({
    name: 'sensei', owner: { name: 'spboyer' },
    plugins: [{ name: 'sensei', source: './plugins/sensei' }],
  }));
  put(root, 'LICENSE.txt', 'Fixture license\r\nCopyright fixture\rPermission granted.\r\n');
  put(root, 'SKILL.md', [
    '---', 'name: sensei', 'description: "test"', '---', '# Sensei',
    '   From the Sensei checkout, pass the target repository root and a path relative',
    '   to it: `npm run tokens -- count --root <target-repo> <skill-path>/SKILL.md`.',
    'Use `npm run --silent tokens -- score --root <target-repo> <skill-path>`.',
    '[loop](references/loop.md)', '',
  ].join('\r\n'));
  for (const resource of resourceFiles) put(root, `references/${resource}`, `# ${resource}\n`);
  put(root, 'references/skillsbench.md', '# Internal research note\n');
  put(root, 'references/loop.md',
    'npm run tokens -- count --root {target-repo} {skills-dir}/SKILL.md\n' +
    '[template](test-templates/skill-init.md)\n');
  put(root, 'references/configuration.md',
    'From a current checkout with script dependencies installed:\n' +
    'npm run --silent tokens -- eval manifest.json --root=/target --format=json\n' +
    '[release status](../README.md#distribution-and-release-status)\n');
  put(root, 'references/examples.md',
    'When Sensei is installed separately from the target project, run from the Sensei\n' +
    'checkout and pass the target root plus paths relative to it:\n' +
    'npm run tokens -- score --root <target-repo> <skill-path>\n');
  put(root, 'references/scoring.md',
    '`npm run tokens -- score <skill-dir>`\n' +
    '| `checks` | Optional Sensei authoring suggestions, informed in part by [SkillsBench](skillsbench.md) |\n' +
    '### SkillsBench-informed checks\n' +
    'When running from\na Sensei checkout against a separate target repository, add\n' +
    '`--root <target-repo>` and pass positional paths relative to that root.\n' +
    '[design](../docs/plans/2026-11-13-evidence-ladder-design.md)\n');
  put(root, 'references/test-templates/skill-init.md',
    'npm run tokens -- check --root "$target_root" skills/skill-name/SKILL.md\n' +
    'Run these commands from the Sensei checkout and set `target_root` to the target\n' +
    'repository\'s absolute path.\n[portability](../portability.md)\n');
  put(root, 'references/distribution.md',
    'From a separate source checkout:\n```\nnpm run build\n```\n' +
    '[workflow](../.github/workflows/package-skill.yml)\n' +
    '[release]: ../README.md#distribution-and-release-status\n');
  put(root, 'references/evaluation.md',
    'From a separate source checkout:\n```\nnpm run --silent tokens -- eval manifest.json\n```\n');
  for (const name of [
    'README.md', '.github/workflows/package-skill.yml',
    'docs/plans/2026-11-13-evidence-ladder-design.md',
  ]) put(root, name, '# Source target\n');
  return root;
}

function filesBelow(root, relative = '') {
  return readdirSync(path.join(root, ...relative.split('/').filter(Boolean)), { withFileTypes: true })
    .flatMap(entry => {
      const name = relative ? `${relative}/${entry.name}` : entry.name;
      return entry.isDirectory() ? filesBelow(root, name) : [name];
    }).sort();
}

function snapshot(root) {
  const output = path.join(root, 'plugins', 'sensei');
  return Object.fromEntries(filesBelow(output).map(name => [
    name, readFileSync(path.join(output, ...name.split('/'))).toString('base64'),
  ]));
}

function linkDirectory(t, target, link) {
  try {
    symlinkSync(target, link, process.platform === 'win32' ? 'junction' : 'dir');
    return true;
  } catch (error) {
    if (['EPERM', 'EACCES', 'ENOSYS'].includes(error.code)) {
      t.skip(`Directory links unavailable: ${error.code}`);
      return false;
    }
    throw error;
  }
}

test('checked-in plugin matches its canonical inputs', () => {
  generateCopilotPlugin(repo, { check: true });
});

test('checked-in plugin ships exactly the public package inventory', () => {
  assert.deepEqual(filesBelow(checkedInOutput), expectedPackageFiles);
});

test('checked-in Markdown preserves scoring guidance and public links without internal attribution', () => {
  const internalAttribution = /skills[ -]?bench|2602\.12670|benchmarking how well agent skills work across diverse tasks/i;
  for (const name of filesBelow(checkedInOutput).filter(name => /\.md$/i.test(name))) {
    const content = readFileSync(path.join(checkedInOutput, ...name.split('/')), 'utf8');
    assert.ok(!internalAttribution.test(content), `Internal research attribution in ${name}`);
  }
  const scoring = readFileSync(path.join(checkedInOutput, 'skills', 'sensei', 'references', 'scoring.md'), 'utf8');
  for (const guidance of [
    '| `checks` | Optional Sensei authoring suggestions |',
    '### Advisory checks',
    '`over-specificity` are pattern-based observations.',
    'Preserve useful content and evaluate outcomes',
    '[Agent Skills specification](https://agentskills.io/specification.md)',
    '](https://github.com/spboyer/sensei/blob/main/docs/plans/2026-11-13-evidence-ladder-design.md)',
    '[portability](portability.md)',
    '[PR #5](https://github.com/spboyer/sensei/pull/5)',
  ]) {
    assert.ok(scoring.includes(guidance), `Missing public scoring content: ${guidance}`);
  }
});

test('fixture: adapts current canonical sources without generating the real output', t => {
  const root = fixture(t);
  for (const name of ['SKILL.md', ...resourceFiles
    .filter(name => name !== 'distribution.md')
    .map(name => `references/${name}`)]) {
    put(root, name, readFileSync(path.join(repo, ...name.split('/'))));
  }
  generateCopilotPlugin(root);
  generateCopilotPlugin(root, { check: true });
});

test('fixture: generates the exact deterministic package and preserves commands and links', t => {
  const root = fixture(t);
  generateCopilotPlugin(root);
  const output = path.join(root, 'plugins', 'sensei');
  assert.deepEqual(filesBelow(output), expectedPackageFiles);
  assert.deepEqual(readFileSync(path.join(output, 'LICENSE.txt')),
    Buffer.from(readFileSync(path.join(root, 'LICENSE.txt'), 'utf8').replace(/\r\n?/g, '\n'), 'utf8'));
  assert.deepEqual(JSON.parse(readFileSync(path.join(output, 'plugin.json'), 'utf8')), {
    $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json', name: 'sensei',
  });
  const content = name => readFileSync(path.join(output, 'skills', 'sensei', ...name.split('/')), 'utf8');
  const skill = content('SKILL.md');
  assert.ok(skill.startsWith('---\nname: sensei\ndescription: "test"\n---\n'));
  assert.match(skill, /sensei --help[\s\S]*stop CLI[\s\S]*does not fetch or install/);
  assert.match(skill, /sensei count --root <target-repo> <skill-path>\/SKILL\.md/);
  assert.match(skill, /sensei score --root <target-repo> <skill-path>/);
  assert.match(content('references/configuration.md'), /sensei eval manifest\.json --root=\/target --format=json/);
  assert.match(content('references/loop.md'), /\[template\]\(test-templates\/skill-init\.md\)/);
  assert.match(content('references/scoring.md'),
    /https:\/\/github\.com\/spboyer\/sensei\/blob\/main\/docs\/plans\/2026-11-13-evidence-ladder-design\.md/);
  assert.match(content('references/distribution.md'),
    /\[release\]: https:\/\/github\.com\/spboyer\/sensei\/blob\/main\/README\.md#distribution-and-release-status/);
  assert.match(content('references/evaluation.md'), /From a separate source checkout:[\s\S]*npm run --silent tokens -- eval/);
  for (const name of filesBelow(output)) {
    assert.ok(!readFileSync(path.join(output, ...name.split('/')), 'utf8').includes('\r'), name);
  }
  const first = snapshot(root);
  generateCopilotPlugin(root, { check: true });
  generateCopilotPlugin(root);
  assert.deepEqual(snapshot(root), first);
  const cli = spawnSync(process.execPath, [script, '--check'], { cwd: root, encoding: 'utf8' });
  assert.equal(cli.status, 0, cli.stderr);
});

test('fixture: detects stale, missing, and unexpected output without changing it', t => {
  const root = fixture(t);
  generateCopilotPlugin(root);
  put(root, 'plugins/sensei/skills/sensei/SKILL.md', 'stale\n');
  let before = snapshot(root);
  assert.throws(() => generateCopilotPlugin(root, { check: true }), /Stale plugin file/);
  assert.deepEqual(snapshot(root), before);
  generateCopilotPlugin(root);
  put(root, 'plugins/sensei/LICENSE.txt', 'stale\n');
  before = snapshot(root);
  assert.throws(() => generateCopilotPlugin(root, { check: true }), /Stale plugin file: LICENSE\.txt/);
  assert.deepEqual(snapshot(root), before);
  generateCopilotPlugin(root);
  rmSync(path.join(root, 'plugins/sensei/LICENSE.txt'));
  before = snapshot(root);
  assert.throws(() => generateCopilotPlugin(root, { check: true }), /Missing plugin file: LICENSE\.txt/);
  assert.deepEqual(snapshot(root), before);
  generateCopilotPlugin(root);
  rmSync(path.join(root, 'plugins/sensei/plugin.json'));
  before = snapshot(root);
  assert.throws(() => generateCopilotPlugin(root, { check: true }), /Missing plugin file/);
  assert.deepEqual(snapshot(root), before);
  generateCopilotPlugin(root);
  put(root, 'plugins/sensei/unexpected.txt', 'preserve\n');
  before = snapshot(root);
  assert.throws(() => generateCopilotPlugin(root), /Unexpected plugin file/);
  assert.throws(() => generateCopilotPlugin(root, { check: true }), /Unexpected plugin file/);
  assert.deepEqual(snapshot(root), before);
});

test('fixture: rejects catalog mismatch and unsafe or missing resource edges before writes', t => {
  const root = fixture(t);
  generateCopilotPlugin(root);
  const before = snapshot(root);
  const license = path.join(root, 'LICENSE.txt');
  const notice = readFileSync(license);
  rmSync(license);
  mkdirSync(license);
  assert.throws(() => generateCopilotPlugin(root), /Not a regular file: LICENSE\.txt/);
  assert.throws(() => generateCopilotPlugin(root, { check: true }), /Not a regular file: LICENSE\.txt/);
  rmSync(license, { recursive: true });
  writeFileSync(license, notice);
  put(root, '.github/plugin/marketplace.json', JSON.stringify({
    name: 'sensei', owner: { name: 'spboyer' }, plugins: [{ name: 'other', source: './plugins/sensei' }],
  }));
  assert.throws(() => generateCopilotPlugin(root), /Marketplace identity/);
  put(root, '.github/plugin/marketplace.json', JSON.stringify({
    name: 'sensei', owner: { name: 'spboyer' }, plugins: [{ name: 'sensei', source: './plugins/sensei' }],
  }));
  put(root, 'references/portability.md', '[escape](../../outside.md)\n');
  assert.throws(() => generateCopilotPlugin(root), /Escaping relative link/);
  put(root, 'references/portability.md', '[[nested label]](../../outside.md)\n');
  assert.throws(() => generateCopilotPlugin(root), /Escaping relative link/);
  put(root, 'references/portability.md', '[encoded](%2e%2e/%2e%2e/outside.md)\n');
  assert.throws(() => generateCopilotPlugin(root), /Escaping relative link/);
  put(root, 'references/portability.md', '[absolute](file:///outside.md)\n');
  assert.throws(() => generateCopilotPlugin(root), /Unsupported link scheme/);
  put(root, 'references/portability.md', '[unknown](unapproved.md)\n');
  put(root, 'references/unapproved.md', '# Not bundled\n');
  assert.throws(() => generateCopilotPlugin(root), /Unknown relative link/);
  put(root, 'references/portability.md', '[missing](examples.md)\n');
  rmSync(path.join(root, 'references/examples.md'));
  assert.throws(() => generateCopilotPlugin(root), /ENOENT/);
  assert.deepEqual(snapshot(root), before);
});

test('fixture: rejects multiline labels and raw HTML before writes', t => {
  const root = fixture(t);
  generateCopilotPlugin(root);
  const before = snapshot(root);
  for (const content of [
    '[split\nlabel](unapproved.md)\n',
    '![[split\nlabel]](unapproved.png)\n',
  ]) {
    put(root, 'references/portability.md', content);
    assert.throws(() => generateCopilotPlugin(root), /Unsupported multiline Markdown link/);
    assert.throws(() => generateCopilotPlugin(root, { check: true }), /Unsupported multiline Markdown link/);
  }
  for (const content of [
    '<img src="unapproved.png">\n',
    '<a href="unapproved.md">link</a>\n',
    '<img\nsrc="unapproved.png">\n',
    '<div>\n```\n<img src="unapproved.png">\n```\n</div>\n',
  ]) {
    put(root, 'references/portability.md', content);
    assert.throws(() => generateCopilotPlugin(root), /Unsupported raw HTML tag/);
    assert.throws(() => generateCopilotPlugin(root, { check: true }), /Unsupported raw HTML tag/);
  }
  for (const content of [
    'Unmatched `\n<div>\n<img src="unapproved.png">\n</div>\n`\n',
    'Unmatched `\n- [split\n  label](unapproved.md) `\n',
  ]) {
    put(root, 'references/portability.md', content);
    assert.throws(() => generateCopilotPlugin(root), /Unsupported ambiguous multiline code span/);
    assert.throws(() => generateCopilotPlugin(root, { check: true }), /Unsupported ambiguous multiline code span/);
  }
  assert.deepEqual(snapshot(root), before);
});

test('fixture: preserves unsupported link examples inside code', t => {
  const root = fixture(t);
  const content = [
    'Inline `<img src="unapproved.png">`.',
    'Inline multiline `<img',
    'src="unapproved.png">`.',
    '```md',
    '[split',
    'label](unapproved.md)',
    '> [project]: ../README.md',
    '<img src="unapproved.png">',
    '```',
    '',
  ].join('\n');
  put(root, 'references/portability.md', content);
  generateCopilotPlugin(root);
  assert.equal(readFileSync(path.join(root, 'plugins', 'sensei', 'skills', 'sensei',
    'references', 'portability.md'), 'utf8'), content);
});

test('fixture: rejects blockquoted link definitions in generation and check mode', t => {
  const root = fixture(t);
  generateCopilotPlugin(root);
  const before = snapshot(root);
  for (const definition of [
    '> [project]: ../README.md',
    ' > > [project]:\n > > unapproved.md',
  ]) {
    put(root, 'references/portability.md', `${definition}\n\n[Read more][project]\n`);
    for (const check of [false, true]) {
      assert.throws(() => generateCopilotPlugin(root, { check }),
        /Unsupported blockquoted link definition in references\/portability\.md/);
      assert.deepEqual(snapshot(root), before);
    }
  }
});

test('fixture: rejects junctions and symlinks in input and output paths', t => {
  const root = fixture(t);
  generateCopilotPlugin(root);
  const before = snapshot(root);
  const license = path.join(root, 'LICENSE.txt');
  const notice = readFileSync(license);
  rmSync(license);
  if (!linkDirectory(t, path.join(root, 'references'), license)) return;
  const licenseLinkError = process.platform === 'win32'
    ? /Windows reparse-point preflight failed: Reparse point is not allowed: .*LICENSE\.txt/
    : /Symbolic link|junction|redirected path/;
  assert.throws(() => generateCopilotPlugin(root), licenseLinkError);
  assert.throws(() => generateCopilotPlugin(root, { check: true }), licenseLinkError);
  assert.deepEqual(snapshot(root), before);
  rmSync(license);
  writeFileSync(license, notice);
  const templateDir = path.join(root, 'references', 'test-templates');
  const moved = path.join(root, 'reference-source');
  renameSync(templateDir, moved);
  if (!linkDirectory(t, moved, templateDir)) return;
  assert.throws(() => generateCopilotPlugin(root), /Symbolic link|junction|redirected path|Reparse point/);
  rmSync(templateDir);
  renameSync(moved, templateDir);
  const link = path.join(root, 'plugins', 'sensei', 'unsafe-link');
  if (!linkDirectory(t, path.join(root, 'references'), link)) return;
  assert.throws(() => generateCopilotPlugin(root, { check: true }), /Symbolic link|junction|redirected path|Reparse point/);
  assert.throws(() => generateCopilotPlugin(root), /Symbolic link|junction|redirected path|Reparse point/);
});

test('fixture: refuses to overwrite a hard-linked output file', t => {
  const root = fixture(t);
  generateCopilotPlugin(root);
  const target = path.join(root, 'plugins', 'sensei', 'plugin.json');
  const source = path.join(root, 'README.md');
  rmSync(target);
  try {
    linkSync(source, target);
  } catch (error) {
    if (['EPERM', 'EACCES', 'ENOSYS'].includes(error.code)) {
      t.skip(`Hard links unavailable: ${error.code}`);
      return;
    }
    throw error;
  }
  assert.throws(() => generateCopilotPlugin(root), /Hard-linked plugin file/);
  assert.equal(readFileSync(source, 'utf8'), '# Source target\n');
});
