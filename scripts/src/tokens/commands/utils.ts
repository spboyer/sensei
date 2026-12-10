/**
 * Shared utility functions for token commands
 */

import { readFileSync, readdirSync, existsSync, lstatSync, realpathSync, statSync, Dirent } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { TokenLimitsConfig, TokenScanError } from './types.js';
import {
  DEFAULT_LIMITS,
  EXCLUDED_DIRS,
  globToRegex,
  isMarkdownFile,
  normalizePath,
  getErrorMessage
} from './types.js';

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

export function resolveRootDir(root?: string): string {
  const rootDir = resolve(process.cwd(), root ?? '.');
  if (!existsSync(rootDir)) {
    throw new Error(`Root path not found: ${rootDir}`);
  }
  if (!statSync(rootDir).isDirectory()) {
    throw new Error(`Root path is not a directory: ${rootDir}`);
  }
  return rootDir;
}

function isOutsideRoot(rootDir: string, fullPath: string): boolean {
  const relativePath = relative(rootDir, fullPath);
  return relativePath === '..' || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath);
}

export function resolvePathFromRoot(rootDir: string, inputPath: string): string {
  const fullPath = resolveLexicalPathFromRoot(rootDir, inputPath);
  if (existsSync(fullPath)) {
    assertRealPathWithinRoot(rootDir, fullPath, inputPath);
  }
  return fullPath;
}

export function resolveLexicalPathFromRoot(rootDir: string, inputPath: string): string {
  const fullPath = isAbsolute(inputPath) ? resolve(inputPath) : resolve(rootDir, inputPath);
  if (isOutsideRoot(rootDir, fullPath)) {
    throw new Error(`Path is outside the configured root: ${inputPath}`);
  }
  return fullPath;
}

export function assertRealPathWithinRoot(rootDir: string, fullPath: string, inputPath: string): void {
  const realRootDir = realpathSync.native(rootDir);
  const realFullPath = realpathSync.native(fullPath);
  if (isOutsideRoot(realRootDir, realFullPath)) {
    throw new Error(`Path is outside the configured root: ${inputPath}`);
  }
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

export function reportDiscoveryErrorWhenDebug(issue: TokenScanError): void {
  if (process.env.DEBUG) {
    console.error(`Failed to read directory ${issue.path}: ${issue.message}`);
  }
}
