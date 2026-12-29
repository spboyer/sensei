/**
 * Check markdown files against token limits
 */

import { readFileSync } from 'node:fs';
import { posix, relative } from 'node:path';
import {
  collectMarkdownFiles,
  createLimitResolver,
  loadConfig,
  readScannedFiles,
  reportScanErrors,
  resolvePathFromRoot,
  resolveRootDir
} from './utils.js';
import {
  estimateTokens,
  getErrorMessage,
  normalizeLineEndings,
  normalizePath,
  type ValidationResult,
  type ValidationReport,
  type TokenScanError,
  type RootConfigOptions
} from './types.js';

interface CheckOptions extends RootConfigOptions {
  readonly format?: 'json' | 'table';
  readonly strict?: boolean;
  readonly quiet?: boolean;
  readonly expect?: string;
}

interface ExpectedCoverage {
  readonly expectedFiles: number;
  readonly missingFiles: string[];
}

const DEFAULT_OPTIONS: CheckOptions = {
  format: 'table',
  strict: false,
  quiet: false
};

/**
 * Checks a single file against its token limit.
 */
function checkFile(
  filePath: string,
  content: string,
  rootDir: string,
  resolveLimit: ReturnType<typeof createLimitResolver>
): ValidationResult {
  const relativePath = normalizePath(relative(rootDir, filePath));
  const tokens = estimateTokens(content);
  const { limit, pattern } = resolveLimit(relativePath);
  return { file: relativePath, tokens, limit, exceeded: tokens > limit, pattern };
}

function readExpectedFiles(rootDir: string, listPath: string): Set<string> {
  let bytes: Buffer;
  try {
    bytes = readFileSync(resolvePathFromRoot(rootDir, listPath));
  } catch (error) {
    throw new Error(`Cannot read --expect file "${listPath}": ${getErrorMessage(error)}`);
  }

  let content: string;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  try {
    content = decoder.decode(bytes);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    throw new Error(`--expect file "${listPath}" is not valid UTF-8.`);
  }

  const expectedFiles = new Set<string>();
  for (const [index, line] of normalizeLineEndings(content).split('\n').entries()) {
    const entry = normalizePath(line.trim());
    if (!entry || entry.startsWith('#')) continue;
    const normalized = posix.normalize(entry);
    if (posix.isAbsolute(entry) || /^[a-z]:/i.test(entry) || /^[a-z]:/i.test(normalized) ||
        normalized === '..' || normalized.startsWith('../') ||
        normalized === '.' || normalized === './' || entry.includes('\0')) {
      throw new Error(`Invalid path in --expect file "${listPath}" at line ${index + 1}: ${line.trim()}. Expected a root-relative file path.`);
    }
    expectedFiles.add(normalized);
  }
  if (expectedFiles.size === 0) {
    throw new Error(`--expect file "${listPath}" must list at least one file.`);
  }
  return expectedFiles;
}

/**
 * Outputs results as a formatted table.
 */
function outputTable(
  results: ValidationResult[],
  quiet: boolean,
  complete: boolean,
  failedFiles: number,
  coverage?: ExpectedCoverage
): void {
  if (quiet) return;
  if (results.length === 0 && complete) {
    console.log('No markdown files found.');
    return;
  }
  
  const exceeded = results.filter(r => r.exceeded);
  const passed = results.length - exceeded.length;
  const suffix = coverage ? ` \u2014 expected ${coverage.expectedFiles}, ${coverage.missingFiles.length} missing` : '';
  
  if (results.length > 0) {
    const maxPathLen = Math.max(...results.map(r => r.file.length), 4);
    const header = `${'File'.padEnd(maxPathLen)}  ${'Tokens'.padStart(8)}  ${'Limit'.padStart(8)}  Status`;
    
    console.log(header);
    console.log('-'.repeat(header.length + 10));
    
    for (const result of results) {
      const status = result.exceeded ? '❌ EXCEEDED' : '✅ OK';
      console.log(
        `${result.file.padEnd(maxPathLen)}  ${result.tokens.toString().padStart(8)}  ${result.limit.toString().padStart(8)}  ${status}`
      );
    }
    
    console.log('-'.repeat(header.length + 10));
    if (complete) console.log(`\n${passed}/${results.length} files within limits${suffix}`);
  }
  
  if (exceeded.length > 0) {
    console.log(`\n⚠️  ${exceeded.length} file(s) exceed their token limits:`);
    for (const result of exceeded) {
      const over = result.tokens - result.limit;
      console.log(`   ${result.file}: ${result.tokens} tokens (${over} over limit of ${result.limit})`);
    }
  }

  if (!complete) {
    const prefix = results.length > 0 ? '\n' : '';
    console.log(`${prefix}${passed}/${results.length + failedFiles} files within limits \u2014 scan incomplete (${failedFiles} unreadable)${suffix}`);
  }

  if (coverage && coverage.missingFiles.length > 0) {
    console.log('\nMissing expected files:');
    for (const file of coverage.missingFiles) console.log(`   ${file}`);
  }
}

/**
 * Main check command.
 */
export function check(paths: string[], options: CheckOptions = {}): void {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const rootDir = resolveRootDir(opts.root);
  const resolveLimit = createLimitResolver(loadConfig(rootDir, opts.config));
  const errors: TokenScanError[] = [];
  const filesToProcess = collectMarkdownFiles(rootDir, paths, errors);
  const expected = opts.expect === undefined ? undefined : readExpectedFiles(rootDir, opts.expect);
  const { results, failedFiles, failedPaths } = readScannedFiles(
    rootDir,
    filesToProcess,
    (file, content) => checkFile(file, content, rootDir, resolveLimit),
    errors
  );
  
  // Sort by exceeded first, then by path
  results.sort((a, b) => {
    if (a.exceeded !== b.exceeded) {
      return a.exceeded ? -1 : 1;
    }
    return a.file.localeCompare(b.file);
  });
  
  let coverage: ExpectedCoverage | undefined;
  if (expected) {
    const seen = new Set(results.map(result => result.file));
    for (const file of failedPaths) seen.add(file);
    coverage = {
      expectedFiles: expected.size,
      missingFiles: [...expected].filter(file => !seen.has(file)).sort()
    };
  }
  const complete = errors.length === 0 && (coverage?.missingFiles.length ?? 0) === 0;
  const exceededCount = results.filter(r => r.exceeded).length;
  if (opts.format === 'json') {
    const report: ValidationReport = {
      timestamp: new Date().toISOString(),
      totalFiles: results.length,
      discoveredFiles: results.length + failedFiles,
      failedFiles,
      exceededCount,
      results,
      complete,
      errors,
      ...coverage
    };
    console.log(JSON.stringify(report, null, 2));
  } else {
    outputTable(results, opts.quiet ?? false, complete, failedFiles, coverage);
    if (!complete) console.error('Token check scan is incomplete.');
  }

  reportScanErrors(errors);

  if (!complete || (opts.strict && exceededCount > 0)) {
    process.exitCode = 1;
  }
}
