/**
 * Root-contained path resolution shared by core evaluation and CLI commands.
 */

import { existsSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';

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

// Windows file IDs can exceed Number.MAX_SAFE_INTEGER, so compare identities as bigints.
export function isSameFile(first: string, second: string): boolean {
  const a = statSync(first, { bigint: true });
  const b = statSync(second, { bigint: true });
  return a.dev === b.dev && a.ino === b.ino;
}

export function assertRealPathWithinRoot(rootDir: string, fullPath: string, inputPath: string): void {
  const realRootDir = realpathSync.native(rootDir);
  const realFullPath = realpathSync.native(fullPath);
  if (isOutsideRoot(realRootDir, realFullPath)) {
    throw new Error(`Path is outside the configured root: ${inputPath}`);
  }
}
