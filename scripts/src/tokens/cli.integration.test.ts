import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const REGRESSION_TIMEOUT_MS = 60_000;

function runCli(args: string[], cwd: string): string {
  return execFileSync(process.execPath, ['--import', 'tsx', 'src/tokens/cli.ts', ...args], {
    cwd,
    encoding: 'utf-8'
  });
}

function spawnCli(args: string[], cwd: string) {
  return spawnSync(process.execPath, ['--import', 'tsx', 'src/tokens/cli.ts', ...args], {
    cwd,
    encoding: 'utf-8'
  });
}

describe('Sensei CLI integration', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(process.cwd(), '.sensei-cli-'));
    writeFileSync(join(tempDir, 'SKILL.md'), `---
name: external-skill
description: "Analyze external skills. WHEN: \\"external skill\\", \\"skill validation\\", \\"sensei check\\"."
---

# External Skill

Analyze external skills.
`);
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('scores a skill from --root when invoked outside the skill directory', () => {
    const output = runCli(['score', '--root', tempDir, '--format=json'], process.cwd());
    const result = JSON.parse(output);

    expect(result.skillPath).toBe(tempDir);
    expect(result.specChecks.some((check: { name: string; status: string }) =>
      check.name === 'spec-name' && check.status === 'ok'
    )).toBe(true);
  });

  it('does not report a negative-only description as a positive USE FOR: trigger (#127)', () => {
    const skillDir = join(tempDir, 'anti');
    mkdirSync(skillDir);
    writeFileSync(join(skillDir, 'SKILL.md'), `---
name: anti
description: "Analyze meeting notes. DO NOT USE FOR: sending messages."
---

# Analyze notes
`);

    const result = JSON.parse(runCli(['score', 'anti', '--root', tempDir, '--format=json'], process.cwd()));
    const checks = result.checks as Array<{ name: string; status: string; message: string }>;
    const findings = result.findings as Array<{ id: string; state: string }>;
    expect(checks.find(check => check.name === 'cross-model-trigger-format')?.status).toBe('warning');
    expect(checks.find(check => check.name === 'cross-model-anti-trigger')?.message)
      .toBe('Negative routing clause found; validate it with near-miss and sibling-routing cases');
    expect(findings.find(finding => finding.id === 'cross-model-trigger-format')?.state).toBe('warning');
    expect(result.specChecks.every((check: { status: string }) => check.status !== 'error')).toBe(true);
  });

  it('counts, scores and checks an external relative skill path from the Sensei checkout', () => {
    const skillPath = 'skills/external-skill';
    const skillDir = join(tempDir, skillPath);
    mkdirSync(skillDir, { recursive: true });
    writeFileSync(join(skillDir, 'SKILL.md'), readFileSync(join(tempDir, 'SKILL.md'), 'utf8'));

    const count = JSON.parse(runCli(['count', '--root', tempDir, '--format=json', `${skillPath}/SKILL.md`], process.cwd()));
    expect(count.files[`${skillPath}/SKILL.md`]).toBeDefined();

    const score = JSON.parse(runCli(['score', '--root', tempDir, '--format=json', skillPath], process.cwd()));
    expect(score.skillPath).toBe(skillDir);

    const check = JSON.parse(runCli(['check', '--root', tempDir, '--format=json', `${skillPath}/SKILL.md`], process.cwd()));
    expect(check.results[0].file).toBe(`${skillPath}/SKILL.md`);
  });

  it('checks files with an explicit config relative to --root', () => {
    writeFileSync(join(tempDir, 'limits.json'), JSON.stringify({
      defaults: { 'SKILL.md': 1000, '*.md': 1000 },
      overrides: {}
    }));

    const output = runCli(['check', '--root', tempDir, '--config', 'limits.json', '--format=json', 'SKILL.md'], process.cwd());
    const result = JSON.parse(output);

    expect(result.exceededCount).toBe(0);
    expect(result.results).toEqual([
      expect.objectContaining({ file: 'SKILL.md', limit: 1000, exceeded: false })
    ]);
  });

  it('counts and checks LF and CRLF files identically at the token limit', { timeout: REGRESSION_TIMEOUT_MS }, () => {
    const files = ['lf.md', 'crlf.md'];
    writeFileSync(join(tempDir, 'lf.md'), 'abc\ndef\n');
    writeFileSync(join(tempDir, 'crlf.md'), 'abc\r\ndef\r\n');
    writeFileSync(join(tempDir, 'limits.json'), '{"defaults":{"*.md":2}}');
    const args = ['--root', tempDir, '--format=json'];

    const count = JSON.parse(runCli(['count', ...args, ...files], process.cwd()));
    for (const file of files) {
      expect(count.files[file]).toMatchObject({ tokens: 2, characters: 8 });
    }

    const check = spawnCli(['check', ...args, '--config', 'limits.json', '--strict', ...files], process.cwd());
    expect(check.stderr).toBe('');
    expect(JSON.parse(check.stdout)).toMatchObject({
      exceededCount: 0,
      results: expect.arrayContaining(files.map(file => expect.objectContaining({
        file, tokens: 2, limit: 2, exceeded: false
      })))
    });
    expect(check.status).toBe(0);
  });

  it('keeps optional suggestions out of spec results in CLI JSON and real proof', () => {
    const proofPath = join(tempDir, 'audit.md');
    const result = JSON.parse(runCli(['score', '--root', tempDir, '--format=json', `--emit-proof=${proofPath}`], process.cwd()));
    expect(result.specChecks.filter((check: { name: string }) => /license|version/.test(check.name))).toEqual([]);
    expect(result.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'license-recommendation' }),
      expect.objectContaining({ name: 'version-recommendation' })
    ]));
    const proof = readFileSync(proofPath, 'utf8');
    const [spec, advisory] = proof.split('## Advisory Checks');
    expect(spec).not.toContain('license-recommendation');
    expect(advisory).toContain('license-recommendation');
    expect(proof).toContain('not observed activation');
  });

  it('reports malformed YAML via CLI and proof rather than claiming missing fields', () => {
    writeFileSync(join(tempDir, 'SKILL.md'), '---\nname: [unclosed\n---\n');
    const proofPath = join(tempDir, 'audit.md');
    const result = JSON.parse(runCli(['score', '--root', tempDir, '--format=json', `--emit-proof=${proofPath}`], process.cwd()));
    expect(result.specChecks[0].message).toContain('Cannot validate YAML');
    expect(readFileSync(proofPath, 'utf8')).toContain('Cannot validate YAML');
  });

  it('returns non-zero for strict check failures using --root and --config', () => {
    writeFileSync(join(tempDir, 'limits.json'), JSON.stringify({
      defaults: { 'SKILL.md': 1, '*.md': 1 },
      overrides: {}
    }));

    const result = spawnCli(['check', '--root', tempDir, '--config', 'limits.json', '--strict', 'SKILL.md'], process.cwd());

    expect(result.status).toBe(1);
    expect(result.stdout).toContain('EXCEEDED');
  });

  it('rejects positional paths outside --root', () => {
    const result = spawnCli(['check', '--root', tempDir, '--format=json', '../outside.md'], process.cwd());

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('outside the configured root');
    expect(result.stdout).toBe('');
  });

  it.each(['count', 'check', 'suggest'])('rejects missing explicit paths for %s', command => {
    const result = spawnCli([command, '--root', tempDir, 'missing.md'], process.cwd());

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Error: Path not found: missing.md');
    expect(result.stdout).toBe('');
  });

  it.each(['count', 'check', 'suggest'])('allows valid empty directories for %s', command => {
    mkdirSync(join(tempDir, 'empty'));

    const result = spawnCli([command, '--root', tempDir, 'empty'], process.cwd());

    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
  });

  it('reports expected paths discovery never saw in the summary and JSON', () => {
    mkdirSync(join(tempDir, 'skills'));
    writeFileSync(join(tempDir, 'skills', 'SKILL.md'), '# another skill');
    writeFileSync(join(tempDir, 'expected files.txt'),
      '# inventory\r\n\r\n.\\SKILL.md\r\nskills/../skills\\SKILL.md\r\nskills/SKILL.md\r\nz/SKILL.md\r\na/SKILL.md\r\n');
    const args = ['check', '--root', tempDir];
    const table = spawnCli([...args, '--expect', 'expected files.txt'], process.cwd());
    expect(table.status).toBe(1);
    expect(table.stdout).toContain('2/2 files within limits \u2014 scan incomplete (0 unreadable) \u2014 expected 4, 2 missing');
    expect(table.stdout).toMatch(/Missing expected files:\r?\n {3}a\/SKILL\.md\r?\n {3}z\/SKILL\.md/);

    const json = spawnCli([...args, '--expect=expected files.txt', '--format=json', '--strict'], process.cwd());
    expect(json.status).toBe(1);
    expect(JSON.parse(json.stdout)).toMatchObject({
      complete: false, errors: [], totalFiles: 2, discoveredFiles: 2, failedFiles: 0,
      expectedFiles: 4, missingFiles: ['a/SKILL.md', 'z/SKILL.md']
    });
  }, REGRESSION_TIMEOUT_MS);

  it('accepts a covered minimum inventory without dropping extra files or changing default JSON', () => {
    writeFileSync(join(tempDir, 'extra.md'), '# extra');
    writeFileSync(join(tempDir, 'expected.txt'), './SKILL.md\n');
    const args = ['check', '--root', tempDir];
    const table = spawnCli([...args, '--expect=expected.txt'], process.cwd());
    expect(table.status).toBe(0);
    expect(table.stdout).toContain('2/2 files within limits \u2014 expected 1, 0 missing');

    const json = [...args, '--format=json'];
    expect(JSON.parse(runCli([...json, '--expect=expected.txt'], process.cwd()))).toMatchObject({
      complete: true, totalFiles: 2, expectedFiles: 1, missingFiles: []
    });
    const baseline = JSON.parse(runCli(json, process.cwd()));
    expect(baseline).not.toHaveProperty('expectedFiles');
    expect(baseline).not.toHaveProperty('missingFiles');
  }, REGRESSION_TIMEOUT_MS);

  it.each([
    'nested/../../outside.md', '/absolute.md', 'C:\\absolute.md', '\\\\server\\share\\file.md'
  ])('rejects invalid inventory entry %s with its line number', entry => {
    writeFileSync(join(tempDir, 'expected.txt'), `SKILL.md\n# comment\n${entry}\n`);
    const result = spawnCli(['check', '--root', tempDir, '--expect=expected.txt', '--format=json'], process.cwd());
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`--expect file "expected.txt" at line 3: ${entry}`);
    expect(result.stdout).toBe('');
  }, REGRESSION_TIMEOUT_MS);

  it('rejects malformed UTF-8 in an expected inventory before reporting coverage', () => {
    const note = 'note-\uFFFD.md';
    writeFileSync(join(tempDir, note), '# A note');
    writeFileSync(join(tempDir, 'expected.txt'), Buffer.from('6e6f74652dff2e6d640a', 'hex'));

    const result = spawnCli([
      'check', '--root', tempDir, '--expect=expected.txt', '--strict', '--format=json', note
    ], process.cwd());
    expect(result.stderr.trim()).toBe('Error: --expect file "expected.txt" is not valid UTF-8.');
    expect(result.stdout).toBe('');
    expect(result.status).toBe(1);
  }, REGRESSION_TIMEOUT_MS);

  it.each([
    { encoding: 'literal U+FFFD', inventory: 'note-\uFFFD.md', missingFiles: [] },
    { encoding: 'a leading BOM', inventory: '\uFEFFnote-\uFFFD.md', missingFiles: [] },
    { encoding: 'a multibyte path not on disk', inventory: 'note-\u00E9.md', missingFiles: ['note-\u00E9.md'] }
  ])('reports coverage for a valid UTF-8 inventory with $encoding', ({ inventory, missingFiles }) => {
    const note = 'note-\uFFFD.md';
    writeFileSync(join(tempDir, note), '# A note');
    writeFileSync(join(tempDir, 'expected.txt'), `${inventory}\n`, 'utf8');

    const result = spawnCli([
      'check', '--root', tempDir, '--expect=expected.txt', '--strict', '--format=json', note
    ], process.cwd());
    const complete = missingFiles.length === 0;
    expect(result.stderr).toBe('');
    expect(result.status).toBe(complete ? 0 : 1);
    expect(JSON.parse(result.stdout)).toMatchObject({ complete, expectedFiles: 1, missingFiles, errors: [] });
  }, REGRESSION_TIMEOUT_MS);

  it('distinguishes unusable inventories from missing explicit scan paths', () => {
    const args = ['check', '--root', tempDir, '--format=json'];
    const unreadable = spawnCli([...args, '--expect=expected.txt'], process.cwd());
    expect(unreadable.status).toBe(1);
    expect(unreadable.stderr).toContain('Cannot read --expect file "expected.txt"');
    expect(unreadable.stdout).toBe('');

    writeFileSync(join(tempDir, 'expected.txt'), '  \n # comment\n');
    const empty = spawnCli([...args, '--expect=expected.txt'], process.cwd());
    expect(empty.status).toBe(1);
    expect(empty.stderr).toContain('--expect file "expected.txt" must list at least one file');
    expect(empty.stdout).toBe('');

    writeFileSync(join(tempDir, 'expected.txt'), 'missing.md\n');
    const explicit = spawnCli([...args, '--expect=expected.txt', 'missing.md'], process.cwd());
    expect(explicit.status).toBe(1);
    expect(explicit.stderr).toContain('Path not found: missing.md');
    expect(explicit.stdout).toBe('');
  }, REGRESSION_TIMEOUT_MS);

  it.each([false, true])('applies defaults-only limits (explicit config: %s)', { timeout: REGRESSION_TIMEOUT_MS }, explicit => {
    const configArgs = explicit ? ['--config', 'limits.json'] : [];
    writeFileSync(join(tempDir, explicit ? 'limits.json' : '.token-limits.json'), '{"defaults":{"SKILL.md":1}}');
    const args = ['--root', tempDir, '--format=json', ...configArgs, 'SKILL.md'];

    for (const strict of [false, true]) {
      const result = spawnCli(['check', ...args, ...(strict ? ['--strict'] : [])], process.cwd());
      expect(result.stderr).toBe('');
      expect(result.status).toBe(strict ? 1 : 0);
      expect(JSON.parse(result.stdout)).toMatchObject({
        complete: true, errors: [], totalFiles: 1, exceededCount: 1,
        results: [{ file: 'SKILL.md', limit: 1, pattern: 'SKILL.md', exceeded: true }]
      });
    }

    const result = spawnCli(['suggest', ...args, '--min-savings=0'], process.cwd());
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout).analyses).toEqual([
      expect.objectContaining({
        file: 'SKILL.md',
        suggestions: expect.arrayContaining([expect.objectContaining({ issue: expect.stringMatching(/File exceeds token limit \(\d+\/1\)/) })])
      })
    ]);
  });

  it.each([
    ['check', false, false, '{invalid', /JSON/],
    ['check', false, true, '{invalid', /JSON/],
    ['check', true, true, '{invalid', /JSON/],
    ['check', true, false, '{"defaults":{},"overrides":[]}', /overrides/],
    ['suggest', false, false, '{"defaults":[]}', /defaults/],
    ['suggest', true, false, '{"defaults":{},"overrides":null}', /overrides/]
  ] as const)('rejects invalid config for %s (explicit: %s, strict: %s)', { timeout: REGRESSION_TIMEOUT_MS }, (command, explicit, strict, content, cause) => {
    const name = explicit ? 'limits.json' : '.token-limits.json';
    const configPath = join(tempDir, name);
    writeFileSync(configPath, content);
    const result = spawnCli([
      command, '--root', tempDir, '--format=json', 'SKILL.md',
      ...(explicit ? ['--config', name] : []), ...(strict ? ['--strict'] : [])
    ], process.cwd());
    expect(result.stderr).toContain(`Invalid token limits config at ${configPath}:`);
    expect(result.stderr).toMatch(cause);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
  });

  it('uses built-ins only for absent auto config and preserves empty suggestion reports', { timeout: REGRESSION_TIMEOUT_MS }, () => {
    const args = ['--root', tempDir, '--format=json', 'SKILL.md'];
    const result = spawnCli(['check', ...args, '--strict'], process.cwd());
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).results[0]).toMatchObject({ file: 'SKILL.md', limit: 500, exceeded: false });

    const missing = spawnCli(['check', ...args, '--config', 'missing.json'], process.cwd());
    expect(missing.status).toBe(1);
    expect(missing.stdout).toBe('');
    expect(missing.stderr).toContain(`Token limits config not found: ${join(tempDir, 'missing.json')}`);

    const suggestions = spawnCli(['suggest', ...args], process.cwd());
    expect(suggestions.status).toBe(0);
    expect(suggestions.stderr).toBe('');
    expect(JSON.parse(suggestions.stdout)).toMatchObject({ analyses: [], totalPotentialSavings: 0 });
  });
});
