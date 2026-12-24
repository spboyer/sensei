import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { check } from './check.js';
import { compare } from './compare.js';
import { count } from './count.js';
import { suggest } from './suggest.js';
import { getFsErrorCode } from './utils.js';

const faults = vi.hoisted(() => new Map<string, { path: string; error: Error }>());
const GIT_FIXTURE_TIMEOUT_MS = 30_000;

vi.mock(import('node:fs'), async importOriginal => {
  const fs = await importOriginal();
  function withFault<T extends Function>(operation: string, fn: T): T {
    return new Proxy(fn, {
      apply(target, thisArg, args) {
        const fault = faults.get(operation);
        if (fault && fault.path === args[0]) throw fault.error;
        return Reflect.apply(target, thisArg, args);
      }
    });

  }
  return {
    ...fs,
    readdirSync: withFault('readdir', fs.readdirSync),
    readFileSync: withFault('read', fs.readFileSync),
    statSync: withFault('stat', fs.statSync),
    realpathSync: new Proxy(fs.realpathSync, {
      get(target, key, receiver) {
        return key === 'native' ? withFault('realpath', target.native) : Reflect.get(target, key, receiver);
      }
    })
  };
});

describe('token scan error handling', () => {
  let root: string;
  let stdout: string[];
  let stderr: string[];
  let previousExitCode: typeof process.exitCode;
  let exits: number[];
  const cause = 'EACCES: permission denied';
  const validRow = { file: 'good.md', tokens: 2, limit: 2000, pattern: '*.md', exceeded: false };

  beforeEach(() => {
    root = mkdtempSync(join(process.cwd(), '.sensei-scan-'));
    writeFileSync(join(root, 'good.md'), '# good\n');
    previousExitCode = process.exitCode;
    process.exitCode = undefined;
    vi.stubEnv('DEBUG', undefined);
    stdout = [];
    stderr = [];
    exits = [];
    vi.spyOn(console, 'log').mockImplementation(message => { stdout.push(String(message)); });
    vi.spyOn(console, 'error').mockImplementation(message => { stderr.push(String(message)); });
    vi.spyOn(process, 'exit').mockImplementation(code => {
      exits.push(Number(code));
      throw new Error('check must return after writing its report');
    });
  });

  afterEach(() => {
    faults.clear();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    process.exitCode = previousExitCode;
    rmSync(root, { recursive: true, force: true });
  });

  function deny(operation: string, path: string, code = 'EACCES', message = cause): void {
    faults.set(operation, { path, error: Object.assign(new Error(message), { code }) });
  }

  function expectPartial(stage: string, path: string, results: object[], message = cause): void {
    const failedFiles = stage === 'read' ? 1 : 0;
    expect(stdout).toHaveLength(1);
    expect(JSON.parse(stdout[0])).toMatchObject({
      complete: false,
      errors: [{ stage, path, message }],
      totalFiles: results.length,
      discoveredFiles: results.length + failedFiles,
      failedFiles,
      exceededCount: 0,
      results
    });
    expect(stderr).toEqual([expect.stringContaining(path)]);
    expect(stderr[0]).toContain(message);
    expect(stderr[0]).toMatch(stage === 'read' ? /read/i : /discover|directory/i);
    expect(process.exitCode).toBe(1);
    expect(exits).toEqual([]);
  }

  it.each([
    [false, false], [false, true], [true, false], [true, true]
  ])('retains siblings after directory discovery fails (explicit: %s, strict: %s)', (explicit, strict) => {
    const directory = join(root, 'unreadable');
    mkdirSync(directory);
    deny('readdir', directory);
    check(explicit ? ['.'] : [], { root, strict, format: 'json' });
    expectPartial('discovery', directory, [validRow]);
  });

  it.each([
    [false, false], [false, true], [true, false], [true, true]
  ])('retains readable results after a file read fails (explicit: %s, strict: %s)', (explicit, strict) => {
    const file = join(root, 'unreadable.md');
    writeFileSync(file, '# unreadable');
    deny('read', file);
    check(explicit ? ['unreadable.md', 'good.md'] : [], { root, strict, format: 'json', quiet: true });
    expectPartial('read', file, [validRow]);
  });

  it.each(['stat', 'realpath'])('reports explicit selection %s errors without dropping siblings', operation => {
    const file = join(root, 'unreadable.md');
    writeFileSync(file, '# unreadable');
    deny(operation, file);
    check(['unreadable.md', 'good.md'], { root, format: 'json' });
    expectPartial('discovery', file, [validRow]);
  });

  it('reports an unreadable selected scan root even when no rows survive', () => {
    deny('readdir', root);
    check(['.'], { root, format: 'json' });
    expectPartial('discovery', root, []);
  });

  it('reports a file that disappeared after classification as a read failure', () => {
    const file = join(root, 'good.md');
    const message = 'ENOENT: file vanished after selection';
    deny('read', file, 'ENOENT', message);
    check(['good.md'], { root, format: 'json' });
    expectPartial('read', file, [], message);
  });

  it.each([false, true])('counts a failed read in the table summary (explicit: %s)', explicit => {
    const file = join(root, 'unreadable.md');
    writeFileSync(file, '# unreadable');
    deny('read', file);
    check(explicit ? ['unreadable.md', 'good.md'] : [], { root });
    expect(stdout).toContainEqual(expect.stringMatching(/^good\.md\s+/));
    expect(stdout.at(-1)?.trim()).toBe('1/2 files within limits \u2014 scan incomplete (1 unreadable)');
    expect(process.exitCode).toBe(1);
  });

  it('counts a file that fails multiple reads only once in the JSON report', () => {
    const file = join(root, 'unreadable.md');
    writeFileSync(file, '# unreadable');
    deny('read', file);
    check(['.', 'unreadable.md'], { root, format: 'json' });
    expect(JSON.parse(stdout[0])).toMatchObject({
      complete: false, totalFiles: 1, discoveredFiles: 2, failedFiles: 1, results: [validRow]
    });
    expect(process.exitCode).toBe(1);
  });

  it.each([false, true])('does not inflate the denominator for discovery errors (readable sibling: %s)', hasSibling => {
    const directory = join(root, 'unreadable');
    mkdirSync(directory);
    deny('readdir', directory);
    check(hasSibling ? [] : ['unreadable'], { root });
    const known = hasSibling ? 1 : 0;
    expect(stdout.at(-1)?.trim()).toBe(`${known}/${known} files within limits \u2014 scan incomplete (0 unreadable)`);
    expect(stderr).toContainEqual(expect.stringContaining(directory));
    expect(process.exitCode).toBe(1);
  });

  it('ends the incomplete table with the summary after reporting over-limit files', () => {
    const file = join(root, 'unreadable.md');
    writeFileSync(file, '# unreadable');
    deny('read', file);
    writeFileSync(join(root, '.token-limits.json'), '{"defaults":{"*.md":1}}');
    check([], { root });
    expect(stdout).toContainEqual(expect.stringContaining('good.md: 2 tokens'));
    expect(stdout.at(-1)?.trim()).toBe('0/2 files within limits \u2014 scan incomplete (1 unreadable)');
    expect(process.exitCode).toBe(1);
  });

  it('reports a dangling SKILL.md alongside readable files', () => {
    const file = join(root, 'SKILL.md');
    try {
      symlinkSync(join(root, 'missing-target.md'), file, 'file');
    } catch (error) {
      if (getFsErrorCode(error) !== 'EPERM') throw error;
      writeFileSync(file, '# unreadable');
      deny('read', file, 'ENOENT', 'ENOENT: dangling symlink');
    }
    check([], { root });
    expect(stdout).toContainEqual(expect.stringMatching(/^good\.md\s+/));
    expect(stdout.at(-1)?.trim()).toBe('1/2 files within limits \u2014 scan incomplete (1 unreadable)');
    expect(stderr).toContainEqual(expect.stringMatching(/reading .*SKILL\.md: ENOENT/));
    expect(process.exitCode).toBe(1);
  });

  it('distinguishes expected read failures from descendants unseen after a discovery failure', () => {
    const blockedDir = join(root, 'blocked');
    const dangling = join(root, 'dangling.md');
    mkdirSync(blockedDir);
    writeFileSync(join(blockedDir, 'SKILL.md'), '# exists');
    deny('readdir', blockedDir);
    try {
      symlinkSync(join(root, 'missing-target.md'), dangling, 'file');
    } catch (error) {
      if (process.platform !== 'win32' || getFsErrorCode(error) !== 'EPERM') throw error;
      writeFileSync(dangling, '# unreadable');
      deny('read', dangling, 'ENOENT', 'ENOENT: dangling symlink');
    }
    writeFileSync(join(root, 'expected.txt'), 'good.md\ndangling.md\nblocked/SKILL.md\n');

    check([], { root, expect: 'expected.txt', format: 'json' });
    expect(JSON.parse(stdout[0])).toMatchObject({
      complete: false, totalFiles: 1, discoveredFiles: 2, failedFiles: 1,
      expectedFiles: 3, missingFiles: ['blocked/SKILL.md'],
      errors: expect.arrayContaining([
        expect.objectContaining({ stage: 'discovery', path: blockedDir }),
        expect.objectContaining({ stage: 'read', path: dangling })
      ])
    });
    expect(process.exitCode).toBe(1);
  });

  it.each([false, true])('reports an all-unreadable table unless quiet (quiet: %s)', quiet => {
    const file = join(root, 'good.md');
    deny('read', file);
    check(['good.md'], { root, quiet });
    expect(stdout.map(line => line.trim())).toEqual(
      quiet ? [] : ['0/1 files within limits \u2014 scan incomplete (1 unreadable)']
    );
    expect(stderr.join('\n')).toMatch(/incomplete/i);
    expect(stderr.join('\n')).toContain(file);
    expect(stderr.join('\n')).toContain(cause);
    expect(process.exitCode).toBe(1);
  });

  it('keeps the complete table summary unchanged', () => {
    check(['good.md'], { root });
    expect(stdout.at(-1)).toBe('\n1/1 files within limits');
    expect(stderr).toEqual([]);
    expect(process.exitCode).toBeUndefined();
  });

  it.each([undefined, 7])('reports a readable empty selection without changing exit code %s', exitCode => {
    mkdirSync(join(root, 'empty'));
    process.exitCode = exitCode;
    check(['empty'], { root, strict: true, format: 'json' });
    expect(JSON.parse(stdout[0])).toMatchObject({
      complete: true, totalFiles: 0, discoveredFiles: 0, failedFiles: 0, exceededCount: 0, errors: [], results: []
    });
    expect(stderr).toEqual([]);
    expect(process.exitCode).toBe(exitCode);
    expect(exits).toEqual([]);
  });

  it('sorts breached files before passing files and preserves path order within each group', () => {
    writeFileSync(join(root, 'z.md'), '# z\n');
    writeFileSync(join(root, 'b.md'), '# b\n');
    writeFileSync(join(root, 'a.md'), '# a\n');
    writeFileSync(join(root, '.token-limits.json'), '{"defaults":{"*.md":2},"overrides":{"z.md":0,"b.md":0}}');
    check([], { root, format: 'json' });
    expect(JSON.parse(stdout[0])).toMatchObject({
      complete: true, errors: [], totalFiles: 4, exceededCount: 2,
      results: [
        { file: 'b.md', tokens: 1, limit: 0, pattern: 'b.md', exceeded: true },
        { file: 'z.md', tokens: 1, limit: 0, pattern: 'z.md', exceeded: true },
        { file: 'a.md', tokens: 1, limit: 2, pattern: '*.md', exceeded: false },
        { ...validRow, limit: 2 }
      ]
    });
    expect(process.exitCode).toBeUndefined();
  });

  it('returns after emitting a complete strict threshold failure', () => {
    writeFileSync(join(root, '.token-limits.json'), '{"defaults":{"*.md":1},"overrides":{}}');
    check(['good.md'], { root, strict: true, format: 'json' });
    expect(stdout).toHaveLength(1);
    expect(JSON.parse(stdout[0])).toMatchObject({
      complete: true, errors: [], totalFiles: 1, exceededCount: 1,
      results: [{ ...validRow, limit: 1, exceeded: true }]
    });
    expect(stderr).toEqual([]);
    expect(exits).toEqual([]);
    expect(process.exitCode).toBe(1);
  });

  it.each([false, true])('retains debug-only discovery for compare (DEBUG: %s)', { timeout: GIT_FIXTURE_TIMEOUT_MS }, debug => {
    if (debug) vi.stubEnv('DEBUG', '1');
    const directory = join(root, 'unreadable');
    mkdirSync(directory);
    deny('readdir', directory);
    const expectedErrors = debug ? [`Failed to read directory ${directory}: ${cause}`] : [];

    const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'pipe' });
    git('init', '-q');
    git('config', 'core.autocrlf', 'false');
    git('add', 'good.md');
    git('-c', 'user.name=Sensei Tests', '-c', 'user.email=tests@example.com', 'commit', '-qm', 'base');
    const cwd = process.cwd();
    vi.stubEnv('TMPDIR', root);
    vi.stubEnv('TMP', root);
    vi.stubEnv('TEMP', root);
    try {
      process.chdir(root);
      compare(['HEAD', 'WORKING'], { format: 'json' });
    } finally {
      process.chdir(cwd);
    }
    expect(JSON.parse(stdout.pop()!).files).toEqual([expect.objectContaining({ file: 'good.md', status: 'unchanged' })]);
    expect(stderr).toEqual(expectedErrors);
    expect(process.exitCode).toBeUndefined();
    expect(exits).toEqual([]);
  });

  describe.each(['count', 'suggest'] as const)('%s scan completeness', command => {
    const summaryNoun = command === 'count' ? 'file(s) scanned' : 'files analyzed';

    beforeEach(() => {
      writeFileSync(join(root, '.token-limits.json'), '{"defaults":{"*.md":0},"overrides":{}}');
    });

    function run(paths: string[], format: 'json' | 'table'): void {
      if (command === 'count') count(paths, { root, format });
      else suggest(paths, { root, format: format === 'json' ? 'json' : 'text' });
    }

    function expectGoodReported(report: { files?: object; analyses?: object[] }): void {
      if (command === 'count') expect(Object.keys(report.files!)).toEqual(['good.md']);
      else expect(report.analyses).toEqual([expect.objectContaining({ file: 'good.md' })]);
    }

    function expectIncompleteJson(stage: string, path: string, failedFiles: number): void {
      expect(stdout).toHaveLength(1);
      const report = JSON.parse(stdout[0]);
      expect(report).toMatchObject({
        complete: false, errors: [{ stage, path, message: cause }], discoveredFiles: 1 + failedFiles, failedFiles
      });
      expectGoodReported(report);
      expect(stderr).toEqual([expect.stringContaining(path)]);
      expect(stderr[0]).toContain(cause);
      expect(process.exitCode).toBe(1);
      expect(exits).toEqual([]);
    }

    it.each([false, true])('records a directory readdir failure (explicit: %s)', explicit => {
      const directory = join(root, 'unreadable');
      mkdirSync(directory);
      deny('readdir', directory);
      run(explicit ? ['.'] : [], 'json');
      expectIncompleteJson('discovery', directory, 0);
    });

    it.each([false, true])('keeps readable results beside a failed read (explicit: %s)', explicit => {
      const file = join(root, 'unreadable.md');
      writeFileSync(file, '# unreadable');
      deny('read', file);
      run(explicit ? ['unreadable.md', 'good.md'] : [], 'json');
      expectIncompleteJson('read', file, 1);
    });

    it.each(['EPERM', 'EBUSY'])('records an explicit path stat failure (%s) as a discovery error', code => {
      const file = join(root, 'unreadable.md');
      writeFileSync(file, '# unreadable');
      deny('stat', file, code);
      run(['unreadable.md', 'good.md'], 'json');
      expectIncompleteJson('discovery', file, 0);
    });

    it('never prints success text when every selected file is unreadable', () => {
      const file = join(root, 'good.md');
      deny('read', file);
      run(['good.md'], 'table');
      expect(stdout.map(line => line.trim())).toEqual([`0/1 ${summaryNoun} \u2014 scan incomplete (1 unreadable)`]);
      expect(stderr.join('\n')).toMatch(/incomplete/i);
      expect(stderr.join('\n')).toContain(file);
      expect(stderr.join('\n')).toContain(cause);
      expect(process.exitCode).toBe(1);
    });

    it('never prints success text for a discovery-only failure', () => {
      const directory = join(root, 'empty');
      mkdirSync(directory);
      deny('readdir', directory);
      run(['empty'], 'table');
      expect(stdout.map(line => line.trim())).toEqual([`0/0 ${summaryNoun} \u2014 scan incomplete (0 unreadable)`]);
      expect(stderr).toContainEqual(expect.stringContaining(directory));
      expect(process.exitCode).toBe(1);
    });

    it('ends mixed table output with the incomplete summary', () => {
      const file = join(root, 'unreadable.md');
      writeFileSync(file, '# unreadable');
      deny('read', file);
      run([], 'table');
      expect(stdout.join('\n')).toContain('good.md');
      expect(stdout.at(-1)?.trim()).toBe(`1/2 ${summaryNoun} \u2014 scan incomplete (1 unreadable)`);
      expect(process.exitCode).toBe(1);
    });

    it('reports a clean scan as complete and leaves the exit code unset', () => {
      run([], 'json');
      const report = JSON.parse(stdout.pop()!);
      expect(report).toMatchObject({ complete: true, errors: [], discoveredFiles: 1, failedFiles: 0 });
      expectGoodReported(report);
      run([], 'table');
      expect(stdout.join('\n')).not.toMatch(/incomplete/i);
      expect(stderr).toEqual([]);
      expect(process.exitCode).toBeUndefined();
    });

    it('still throws for a missing explicit path', () => {
      expect(() => run(['missing.md'], 'json')).toThrow('Path not found: missing.md');
    });
  });
});
