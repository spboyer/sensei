/**
 * Count tokens in markdown files
 */

import { relative } from 'node:path';
import { collectMarkdownFiles, readScannedFiles, reportScanErrors, resolveRootDir } from './utils.js';
import {
  estimateTokens,
  normalizeLineEndings,
  normalizePath,
  type TokenMetadata,
  type TokenScanError,
  type RootConfigOptions
} from './types.js';

interface CountOptions extends RootConfigOptions {
  readonly format?: 'json' | 'table';
  readonly sort?: 'tokens' | 'name' | 'path';
  readonly minTokens?: number;
  readonly showTotal?: boolean;
}

const DEFAULT_OPTIONS: CountOptions = {
  format: 'table',
  sort: 'path',
  minTokens: 0,
  showTotal: true
};

interface FileResult {
  readonly path: string;
  readonly tokens: number;
  readonly characters: number;
  readonly lines: number;
}

interface ScanSummary {
  readonly readableFiles: number;
  readonly failedFiles: number;
  readonly errors: TokenScanError[];
  readonly complete: boolean;
}

/**
 * Counts tokens in a single file's content.
 */
function countFile(filePath: string, content: string, rootDir: string): FileResult {
  return {
    path: normalizePath(relative(rootDir, filePath)),
    tokens: estimateTokens(content),
    characters: normalizeLineEndings(content).length,
    lines: content.split('\n').length
  };
}

/**
 * Sorts results based on sort option.
 */
function sortResults(results: FileResult[], sort: string): FileResult[] {
  return [...results].sort((a, b) => {
    switch (sort) {
      case 'tokens':
        return b.tokens - a.tokens;
      case 'name':
        const nameA = a.path.split('/').pop() ?? a.path;
        const nameB = b.path.split('/').pop() ?? b.path;
        return nameA.localeCompare(nameB);
      default:
        return a.path.localeCompare(b.path);
    }
  });
}

/**
 * Outputs results as a formatted table.
 */
function outputTable(results: FileResult[], showTotal: boolean, scan: ScanSummary): void {
  if (results.length === 0 && scan.complete) {
    console.log('No markdown files found.');
    return;
  }

  if (results.length > 0) {
    const maxPathLen = Math.max(...results.map(r => r.path.length), 4);
    const header = `${'File'.padEnd(maxPathLen)}  ${'Tokens'.padStart(8)}  ${'Chars'.padStart(8)}  ${'Lines'.padStart(6)}`;

    console.log(header);
    console.log('-'.repeat(header.length));

    for (const result of results) {
      console.log(
        `${result.path.padEnd(maxPathLen)}  ${result.tokens.toString().padStart(8)}  ${result.characters.toString().padStart(8)}  ${result.lines.toString().padStart(6)}`
      );
    }

    if (showTotal) {
      console.log('-'.repeat(header.length));
      const totalTokens = results.reduce((sum, r) => sum + r.tokens, 0);
      const totalChars = results.reduce((sum, r) => sum + r.characters, 0);
      const totalLines = results.reduce((sum, r) => sum + r.lines, 0);
      console.log(
        `${'Total'.padEnd(maxPathLen)}  ${totalTokens.toString().padStart(8)}  ${totalChars.toString().padStart(8)}  ${totalLines.toString().padStart(6)}`
      );
      if (scan.complete) console.log(`\n${results.length} file(s) scanned`);
    }
  }

  if (!scan.complete) {
    const prefix = results.length > 0 ? '\n' : '';
    const discovered = scan.readableFiles + scan.failedFiles;
    console.log(`${prefix}${scan.readableFiles}/${discovered} file(s) scanned \u2014 scan incomplete (${scan.failedFiles} unreadable)`);
  }
}

/**
 * Outputs results as JSON.
 */
function outputJson(results: FileResult[], scan: ScanSummary): void {
  const metadata: TokenMetadata = {
    generatedAt: new Date().toISOString(),
    totalTokens: results.reduce((sum, r) => sum + r.tokens, 0),
    totalFiles: results.length,
    files: Object.fromEntries(
      results.map(r => [
        r.path,
        {
          tokens: r.tokens,
          characters: r.characters,
          lines: r.lines,
          lastUpdated: new Date().toISOString()
        }
      ])
    ),
    discoveredFiles: scan.readableFiles + scan.failedFiles,
    failedFiles: scan.failedFiles,
    complete: scan.complete,
    errors: scan.errors
  };

  console.log(JSON.stringify(metadata, null, 2));
}

/**
 * Main count command.
 */
export function count(paths: string[], options: CountOptions = {}): void {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const rootDir = resolveRootDir(opts.root);
  const errors: TokenScanError[] = [];
  const filesToProcess = collectMarkdownFiles(rootDir, paths, errors);
  const { results: readable, failedFiles } = readScannedFiles(
    rootDir,
    filesToProcess,
    (file, content) => countFile(file, content, rootDir),
    errors
  );
  const scan: ScanSummary = { readableFiles: readable.length, failedFiles, errors, complete: errors.length === 0 };
  const results = readable.filter(r => r.tokens >= (opts.minTokens ?? 0));

  // Sort results
  const sorted = sortResults(results, opts.sort ?? 'path');

  // Output results
  if (opts.format === 'json') {
    outputJson(sorted, scan);
  } else {
    outputTable(sorted, opts.showTotal ?? true, scan);
    if (!scan.complete) console.error('Token count scan is incomplete.');
  }

  reportScanErrors(errors);
  if (!scan.complete) process.exitCode = 1;
}