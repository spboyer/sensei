import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lstatSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createLimitResolver, loadConfig, resolvePathFromRoot, resolveRootDir } from './utils.js';
import { MAX_PATTERN_LENGTH } from './types.js';

vi.mock('node:fs', async importOriginal => {
  const fs = await importOriginal<typeof import('node:fs')>();
  return { ...fs, readFileSync: vi.fn(fs.readFileSync), lstatSync: vi.fn(fs.lstatSync) };
});

describe('root and config utilities', () => {
  let tempDir: string;
  beforeEach(() => {
    tempDir = mkdtempSync(join(process.cwd(), '.sensei-utils-'));
  });

  afterEach(() => {
    vi.resetAllMocks();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('resolves an explicit root directory', () => {
    const projectDir = join(tempDir, 'project');
    mkdirSync(projectDir);

    expect(resolveRootDir(projectDir)).toBe(projectDir);
  });

  it('loads an explicit config path relative to root', () => {
    const projectDir = join(tempDir, 'project');
    mkdirSync(projectDir);
    writeFileSync(join(projectDir, 'limits.json'), JSON.stringify({
      defaults: { '*.md': 123 },
      overrides: {}
    }));

    expect(loadConfig(projectDir, 'limits.json').defaults['*.md']).toBe(123);
  });

  it('throws when an explicit config path is missing', () => {
    expect(() => loadConfig(tempDir, 'missing.json')).toThrow('Token limits config not found');
  });

  it.each([
    [null, 'configuration'],
    [[], 'configuration'],
    ['config', 'configuration'],
    [{}, 'defaults'],
    [{ defaults: [] }, 'defaults'],
    [{ defaults: { '': 1 } }, 'defaults'],
    [{ defaults: { '*.md': '10' } }, 'defaults["*.md"]'],
    [{ defaults: { '*.md': -1 } }, 'defaults["*.md"]'],
    [{ defaults: { 'docs/(*.md': 1 } }, 'defaults["docs/(*.md"]'],
    [{ defaults: { ['*'.repeat(MAX_PATTERN_LENGTH + 1)]: 2 } }, 'Pattern too long'],
    [{ defaults: {}, overrides: null }, 'overrides'],
    [{ defaults: {}, overrides: [] }, 'overrides'],
    [{ defaults: {}, overrides: 0 }, 'overrides'],
    [{ defaults: {}, overrides: { '': 1 } }, 'overrides'],
    [{ defaults: {}, overrides: { 'SKILL.md': null } }, 'overrides["SKILL.md"]']
  ])('rejects invalid limits %j with a %s diagnostic', (config, field) => {
    const path = join(tempDir, '.token-limits.json');
    writeFileSync(path, JSON.stringify(config));
    for (const explicit of [undefined, path]) {
      expect(() => loadConfig(tempDir, explicit)).toThrow(`Invalid token limits config at ${path}:`);
      expect(() => loadConfig(tempDir, explicit)).toThrow(field);
    }
  });

  it('rejects overflowing numbers rather than accepting an infinite limit', () => {
    writeFileSync(join(tempDir, '.token-limits.json'), '{"defaults":{"*.md":1e999}}');
    expect(() => loadConfig(tempDir)).toThrow('defaults["*.md"]');
  });

  it('accepts empty maps, fractional limits and zero without installing built-in overrides', () => {
    const path = join(tempDir, '.token-limits.json');
    writeFileSync(path, '{"defaults":{},"overrides":{}}');
    expect(loadConfig(tempDir)).toEqual({ defaults: {}, overrides: {} });
    writeFileSync(path, '{"defaults":{"README.md":0,"*.md":2.5}}');
    const resolver = createLimitResolver(loadConfig(tempDir));
    expect(resolver('README.md')).toEqual({ limit: 0, pattern: 'README.md' });
    expect(resolver('other.md')).toEqual({ limit: 2.5, pattern: '*.md' });
  });

  it.each([false, true])('reports unreadable config (explicit: %s)', explicit => {
    const path = join(tempDir, '.token-limits.json');
    vi.mocked(readFileSync).mockImplementationOnce(() => {
      throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' });
    });
    expect(() => loadConfig(tempDir, explicit ? path : undefined))
      .toThrow(`Invalid token limits config at ${path}: EACCES: permission denied`);
  });

  it('rejects a dangling config entry and a failed lookup rather than applying defaults', () => {
    const path = join(tempDir, '.token-limits.json');
    const missingTarget = 'ENOENT: dangling config target';
    const mockMissingTarget = () => vi.mocked(readFileSync).mockImplementationOnce(() => {
      throw Object.assign(new Error(missingTarget), { code: 'ENOENT' });
    });
    const realEntry = lstatSync(tempDir);
    mockMissingTarget();
    vi.mocked(lstatSync).mockReturnValueOnce(realEntry);
    expect(() => loadConfig(tempDir)).toThrow(`Invalid token limits config at ${path}: ${missingTarget}`);

    mockMissingTarget();
    vi.mocked(lstatSync).mockImplementationOnce(() => {
      throw Object.assign(new Error('EACCES: lookup denied'), { code: 'EACCES' });
    });
    expect(() => loadConfig(tempDir)).toThrow(`Invalid token limits config at ${path}: EACCES: lookup denied`);
  });

  it('rejects paths outside the configured root', () => {
    expect(() => resolvePathFromRoot(tempDir, '../outside.md')).toThrow('outside the configured root');
  });

  it('rejects symlinked paths that resolve outside the configured root', () => {
    const projectDir = join(tempDir, 'project');
    const outsideDir = join(tempDir, 'outside');
    mkdirSync(projectDir);
    mkdirSync(outsideDir);
    writeFileSync(join(outsideDir, 'secret.md'), '# outside');
    symlinkSync(outsideDir, join(projectDir, 'link'), process.platform === 'win32' ? 'junction' : 'dir');

    expect(() => resolvePathFromRoot(projectDir, 'link/secret.md')).toThrow('outside the configured root');
  });

  it('reuses ordered limit matchers while preserving precedence and fallback', () => {
    const resolveLimit = createLimitResolver({
      defaults: {
        '*.md': 2000,
        'references/**/*.md': 1000,
        'references/special/*.md': 750
      },
      overrides: {
        'references/special/override.md': 250
      }
    });

    expect(resolveLimit('references/special/override.md')).toEqual({
      limit: 250,
      pattern: 'references/special/override.md'
    });
    expect(resolveLimit('references/special/guide.md')).toEqual({
      limit: 750,
      pattern: 'references/special/*.md'
    });
    expect(resolveLimit('references/nested/guide.md')).toEqual({
      limit: 1000,
      pattern: 'references/**/*.md'
    });
    expect(resolveLimit('README.md')).toEqual({
      limit: 2000,
      pattern: '*.md'
    });
    expect(resolveLimit('notes.txt')).toEqual({
      limit: 2000,
      pattern: '*.md'
    });
  });
});
