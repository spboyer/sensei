/**
 * Check markdown files against token limits
 */

import { readFileSync, statSync, type Stats } from 'node:fs';
import { relative } from 'node:path';
import {
  assertRealPathWithinRoot,
  createLimitResolver,
  findMarkdownFiles,
  getFsErrorCode,
  loadConfig,
  resolveLexicalPathFromRoot,
  resolveRootDir
} from './utils.js';
import {
  estimateTokens,
  normalizePath,
  getErrorMessage,
  type ValidationResult,
  type ValidationReport,
  type TokenScanError,
  type RootConfigOptions
} from './types.js';

interface CheckOptions extends RootConfigOptions {
  readonly format?: 'json' | 'table';
  readonly strict?: boolean;
  readonly quiet?: boolean;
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
  rootDir: string,
  resolveLimit: ReturnType<typeof createLimitResolver>
): ValidationResult | TokenScanError {
  let content: string;
  try {
    content = readFileSync(filePath, 'utf-8');
  } catch (error) {
    return { stage: 'read', path: filePath, message: getErrorMessage(error) };
  }

  const relativePath = normalizePath(relative(rootDir, filePath));
  const tokens = estimateTokens(content);
  const { limit, pattern } = resolveLimit(relativePath);
  return { file: relativePath, tokens, limit, exceeded: tokens > limit, pattern };
}

/**
 * Outputs results as a formatted table.
 */
function outputTable(results: ValidationResult[], quiet: boolean, complete: boolean, failedFiles: number): void {
  if (quiet) return;
  if (results.length === 0 && complete) {
    console.log('No markdown files found.');
    return;
  }
  
  const exceeded = results.filter(r => r.exceeded);
  const passed = results.length - exceeded.length;
  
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
    if (complete) console.log(`\n${passed}/${results.length} files within limits`);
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
    console.log(`${prefix}${passed}/${results.length + failedFiles} files within limits \u2014 scan incomplete (${failedFiles} unreadable)`);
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
  const scanDirectory = (dir: string) => findMarkdownFiles(dir, issue => { errors.push(issue); });
  let filesToProcess: string[] = [];

  if (paths.length === 0) {
    filesToProcess = scanDirectory(rootDir);
  } else {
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
        filesToProcess.push(...scanDirectory(fullPath));
      } else {
        filesToProcess.push(fullPath);
      }
    }
  }
  
  const results: ValidationResult[] = [];
  const failedPaths = new Set<string>();
  for (const file of filesToProcess) {
    const result = checkFile(file, rootDir, resolveLimit);
    if ('stage' in result) {
      errors.push(result);
      failedPaths.add(result.path);
    } else {
      results.push(result);
    }
  }
  
  // Sort by exceeded first, then by path
  results.sort((a, b) => {
    if (a.exceeded !== b.exceeded) {
      return a.exceeded ? -1 : 1;
    }
    return a.file.localeCompare(b.file);
  });
  
  const complete = errors.length === 0;
  const exceededCount = results.filter(r => r.exceeded).length;
  if (opts.format === 'json') {
    const report: ValidationReport = {
      timestamp: new Date().toISOString(),
      totalFiles: results.length,
      discoveredFiles: results.length + failedPaths.size,
      failedFiles: failedPaths.size,
      exceededCount,
      results,
      complete,
      errors
    };
    console.log(JSON.stringify(report, null, 2));
  } else {
    outputTable(results, opts.quiet ?? false, complete, failedPaths.size);
    if (!complete) console.error('Token check scan is incomplete.');
  }

  for (const { stage, path, message } of errors) {
    const operation = stage === 'discovery' ? 'discovering markdown at' : 'reading';
    console.error(`Error ${operation} ${path}: ${message}`);
  }

  if (!complete || (opts.strict && exceededCount > 0)) {
    process.exitCode = 1;
  }
}
