/**
 * Shared utility functions for token commands
 */

import { readFileSync, readdirSync, lstatSync, statSync, Dirent, type Stats } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { assertRealPathWithinRoot, resolveLexicalPathFromRoot } from '../../paths.js';
import type { TokenLimitsConfig, TokenScanError } from './types.js';
import {
  DEFAULT_LIMITS,
  EXCLUDED_DIRS,
  globToRegex,
  isMarkdownFile,
  normalizePath,
  getErrorMessage
} from './types.js';

export { resolvePathFromRoot, resolveRootDir } from '../../paths.js';

/**
 * Loads token limits configuration from .token-limits.json or returns defaults.
 */
export function loadConfig(rootDir: string, explicitConfigPath?: string): TokenLimitsConfig {
  const configPath = explicitConfigPath
    ? resolveConfigPath(rootDir, explicitConfigPath)
    : join(rootDir, '.token-limits.json');

  try {
    const content = readConfigFile(configPath);
    if (content !== undefined) {
      const parsed: unknown = JSON.parse(content);
      if (!isMapping(parsed)) throw new Error('Expected the configuration to be an object');
      return {
        ...parsed,
        defaults: validateLimits(parsed.defaults, 'defaults'),
        overrides: Object.hasOwn(parsed, 'overrides') ? validateLimits(parsed.overrides, 'overrides') : {}
      };
    }
  } catch (error) {
    throw new Error(`Invalid token limits config at ${configPath}: ${getErrorMessage(error)}`, { cause: error });
  }

  if (explicitConfigPath) {
    throw new Error(`Token limits config not found: ${configPath}`);
  }

  return DEFAULT_LIMITS;
}

function readConfigFile(configPath: string): string | undefined {
  try {
    return readFileSync(configPath, 'utf-8');
  } catch (error) {
    if (getFsErrorCode(error) !== 'ENOENT') throw error;

    // A dangling symlink returns ENOENT on read, but its directory entry still exists.
    try {
      lstatSync(configPath);
    } catch (lookupError) {
      if (getFsErrorCode(lookupError) === 'ENOENT') return undefined;
      throw lookupError;
    }
    throw error;
  }
}

export function getFsErrorCode(error: unknown): string | undefined {
  return error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : undefined;
}

function isMapping(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validateLimits(value: unknown, field: 'defaults' | 'overrides'): Record<string, number> {
  if (!isMapping(value)) throw new Error(`"${field}" must be an object mapping paths to token limits`);

  return Object.fromEntries(Object.entries(value).map(([key, limit]) => {
    const entry = `${field}[${JSON.stringify(key)}]`;
    if (key.length === 0) throw new Error(`${entry} must have a non-empty key`);
    if (typeof limit !== 'number' || !Number.isFinite(limit) || limit < 0) {
      throw new Error(`${entry} must be a finite, non-negative number`);
    }
    if (field === 'defaults') {
      try {
        createPatternMatcher(key);
      } catch (error) {
        throw new Error(`${entry}: ${getErrorMessage(error)}`, { cause: error });
      }
    }
    return [key, limit];
  }));
}

function resolveConfigPath(rootDir: string, configPath: string): string {
  return isAbsolute(configPath) ? configPath : resolve(rootDir, configPath);
}

/**
 * Calculates specificity score for a glob pattern.
 */
function getPatternSpecificity(pattern: string): number {
  let score = 0;
  
  if (!pattern.includes('*')) {
    score += 10000;
  }
  
  score += (pattern.split('/').length - 1) * 100;
  
  const starCount = (pattern.match(/(?<!\*)\*(?!\*)/g) || []).length;
  const globstarCount = (pattern.match(/\*\*/g) || []).length;
  score += starCount * 10;
  score -= globstarCount * 50;
  score += pattern.length;
  
  return score;
}

interface CompiledDefault {
  readonly pattern: string;
  readonly limit: number;
  matcher?: (filePath: string) => boolean;
}

export function createLimitResolver(config: TokenLimitsConfig): (filePath: string) => { limit: number; pattern: string } {
  const overrides = Object.entries(config.overrides);
  const defaults: CompiledDefault[] = Object.entries(config.defaults)
    .sort(([a], [b]) => getPatternSpecificity(b) - getPatternSpecificity(a))
    .map(([pattern, limit]) => ({ pattern, limit }));
  const fallback = config.defaults['*.md'] ?? 2000;

  return (filePath: string) => {
    const normalizedPath = normalizePath(filePath);

    // Check overrides first (exact matches)
    for (const [overridePath, limit] of overrides) {
      if (normalizedPath === overridePath || normalizedPath.endsWith('/' + overridePath)) {
        return { limit, pattern: overridePath };
      }
    }

    // Check defaults (sorted by specificity and compiled on first use)
    for (const entry of defaults) {
      entry.matcher ??= createPatternMatcher(entry.pattern);
      if (entry.matcher(normalizedPath)) {
        return { limit: entry.limit, pattern: entry.pattern };
      }
    }

    return { limit: fallback, pattern: '*.md' };
  };
}

function createPatternMatcher(pattern: string): (filePath: string) => boolean {
  if (!pattern.includes('/') && !pattern.includes('*')) {
    return filePath => filePath.endsWith('/' + pattern) || filePath === pattern;
  }

  const regex = globToRegex(pattern);
  return filePath => regex.test(filePath);
}

/**
 * Recursively finds all markdown files in a directory.
 */
export function findMarkdownFiles(dir: string, onDirectoryError: (issue: TokenScanError) => void): string[] {
  const files: string[] = [];

  function walk(directory: string): void {
    let entries: Dirent[];
    try {
      entries = readdirSync(directory, { withFileTypes: true });
    } catch (error) {
      onDirectoryError({ stage: 'discovery', path: directory, message: getErrorMessage(error) });
      return;
    }

    for (const entry of entries) {
      const fullPath = join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!EXCLUDED_DIRS.some(excluded => excluded === entry.name)) {
          walk(fullPath);
        }
      } else if (isMarkdownFile(entry.name)) {
        files.push(fullPath);
      }
    }
  }

  walk(dir);
  return files;
}

/**
 * Resolves the root or explicit paths to markdown files, recording discovery
 * failures (unreadable directories, stat/realpath errors) instead of throwing.
 * A path that does not exist still throws.
 */
export function collectMarkdownFiles(rootDir: string, paths: readonly string[], errors: TokenScanError[]): string[] {
  const scanDirectory = (dir: string) => findMarkdownFiles(dir, issue => { errors.push(issue); });
  if (paths.length === 0) return scanDirectory(rootDir);

  const files: string[] = [];
  for (const p of paths) {
    const fullPath = resolveLexicalPathFromRoot(rootDir, p);
    let stats: Stats | undefined;
    try {
      stats = statSync(fullPath, { throwIfNoEntry: false });
      if (stats) assertRealPathWithinRoot(rootDir, fullPath, p);
    } catch (error) {
      if (!getFsErrorCode(error)) throw error;
      errors.push({ stage: 'discovery', path: fullPath, message: getErrorMessage(error) });
      continue;
    }

    if (!stats) throw new Error(`Path not found: ${p}`);
    if (stats.isDirectory()) {
      files.push(...scanDirectory(fullPath));
    } else {
      files.push(fullPath);
    }
  }
  return files;
}

/**
 * Reads each file, splitting readable results from read failures.
 */
export function readScannedFiles<T>(
  rootDir: string,
  files: readonly string[],
  measure: (filePath: string, content: string) => T,
  errors: TokenScanError[]
): { results: T[]; failedFiles: number; failedPaths: string[] } {
  const results: T[] = [];
  const failedPaths = new Set<string>();
  for (const file of files) {
    let content: string;
    try {
      content = readFileSync(file, 'utf-8');
    } catch (error) {
      errors.push({ stage: 'read', path: file, message: getErrorMessage(error) });
      failedPaths.add(file);
      continue;
    }
    results.push(measure(file, content));
  }
  return {
    results,
    failedFiles: failedPaths.size,
    failedPaths: [...failedPaths].map(file => normalizePath(relative(rootDir, file)))
  };
}

export function reportScanErrors(errors: readonly TokenScanError[]): void {
  for (const { stage, path, message } of errors) {
    const operation = stage === 'discovery' ? 'discovering markdown at' : 'reading';
    console.error(`Error ${operation} ${path}: ${message}`);
  }
}

export function reportDiscoveryErrorWhenDebug(issue: TokenScanError): void {
  if (process.env.DEBUG) {
    console.error(`Failed to read directory ${issue.path}: ${issue.message}`);
  }
}
