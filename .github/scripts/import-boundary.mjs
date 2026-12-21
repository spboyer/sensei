import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(new URL('../../scripts/package.json', import.meta.url));
const ts = require('typescript');

// Core modules must not depend on CLI command implementations; commands may depend on core.
const CORE_FILES = [
  'scripts/src/errors.ts',
  'scripts/src/evidence.ts',
  'scripts/src/host-profiles.ts',
  'scripts/src/paths.ts',
  'scripts/src/repository-analysis.ts',
];
const CORE_DIRS = ['scripts/src/evals'];
const FORBIDDEN_DIR = 'scripts/src/tokens/commands';
const SOURCE_ROOT = 'scripts/src';
const SOURCE_FILE = /\.(?:[cm]?ts|tsx)$/;
const COMPILER_OPTIONS = { module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext };

function toPosix(path) {
  return path.split(sep).join('/');
}

function isWithin(dir, path) {
  const relativePath = relative(dir, path);
  return relativePath !== '..' && !relativePath.startsWith(`..${sep}`) && !isAbsolute(relativePath);
}

function listSources(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return listSources(path);
    return entry.isFile() && SOURCE_FILE.test(entry.name) ? [path] : [];
  });
}

function moduleReferences(sourceFile) {
  const references = [];
  function add(node, specifier) {
    references.push({ node, specifier: specifier && ts.isStringLiteralLike(specifier) ? specifier.text : undefined });
  }
  function visit(node) {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
      add(node, node.moduleSpecifier);
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      add(node, node.moduleReference.expression);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      add(node, node.argument.literal);
    } else if (ts.isCallExpression(node)
      && (node.expression.kind === ts.SyntaxKind.ImportKeyword
        || (ts.isIdentifier(node.expression) && node.expression.text === 'require'))) {
      add(node, node.arguments[0]);
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return references;
}

function resolveTarget(specifier, file) {
  const resolved = ts.resolveModuleName(specifier, file, COMPILER_OPTIONS, ts.sys).resolvedModule;
  if (resolved) return resolve(resolved.resolvedFileName);
  return specifier.startsWith('.') ? resolve(dirname(file), specifier) : undefined;
}

export function checkImportBoundary(root = fileURLToPath(new URL('../../', import.meta.url))) {
  const findings = [];
  const forbiddenDir = resolve(root, FORBIDDEN_DIR);
  const sourceRoot = resolve(root, SOURCE_ROOT);
  const coreSources = [];
  for (const path of CORE_FILES) {
    if (existsSync(resolve(root, path))) coreSources.push(resolve(root, path));
    else findings.push(`${path}: configured core module is missing; update CORE_FILES in .github/scripts/import-boundary.mjs`);
  }
  for (const path of CORE_DIRS) {
    if (existsSync(resolve(root, path))) coreSources.push(...listSources(resolve(root, path)));
    else findings.push(`${path}: configured core directory is missing; update CORE_DIRS in .github/scripts/import-boundary.mjs`);
  }
  const core = new Set(coreSources);
  const display = path => toPosix(relative(root, path));

  const parsed = new Map();
  function referencesOf(file) {
    if (!parsed.has(file)) {
      const sourceFile = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
      parsed.set(file, moduleReferences(sourceFile).map(({ node, specifier }) => {
        const { line, character } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
        const target = specifier === undefined ? undefined : resolveTarget(specifier, file);
        return { location: `${display(file)}:${line + 1}:${character + 1}`, specifier, target };
      }));
    }
    return parsed.get(file);
  }

  // Non-core local modules are followed so a core module cannot reach commands through an intermediary.
  function reachesCommands(file, visited) {
    if (isWithin(forbiddenDir, file)) return { chain: [display(file)], nonLiteral: false };
    if (visited.has(file) || core.has(file) || !isWithin(sourceRoot, file)
      || !SOURCE_FILE.test(file) || !existsSync(file) || !statSync(file).isFile()) return undefined;
    visited.add(file);
    for (const { location, specifier, target } of referencesOf(file)) {
      if (specifier === undefined) return { chain: [location], nonLiteral: true };
      const result = target && reachesCommands(target, visited);
      if (result) return { ...result, chain: [display(file), ...result.chain] };
    }
    return undefined;
  }

  for (const file of coreSources.sort()) {
    for (const { location, specifier, target } of referencesOf(file)) {
      if (specifier === undefined) {
        findings.push(`${location}: core module uses a non-literal module specifier; use a string literal so the boundary can be checked`);
      } else if (target && isWithin(forbiddenDir, target)) {
        findings.push(`${location}: core module imports CLI command implementation '${specifier}' (${display(target)}); move the shared code into a core module under scripts/src instead`);
      } else if (target) {
        const result = reachesCommands(target, new Set());
        if (result?.nonLiteral) {
          findings.push(`${location}: core module reaches a non-literal module specifier through '${specifier}' (${result.chain.join(' -> ')}); use a string literal so the boundary can be checked`);
        } else if (result) {
          findings.push(`${location}: core module reaches CLI command implementation through '${specifier}' (${result.chain.join(' -> ')}); move the shared code into a core module under scripts/src instead`);
        }
      }
    }
  }
  return findings;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const findings = checkImportBoundary();
  if (findings.length) {
    console.error(findings.join('\n'));
    process.exitCode = 1;
  }
}
