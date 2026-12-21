import { spawnSync } from 'node:child_process';
import { lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const schema = 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json';
const upstream = 'https://github.com/spboyer/sensei/blob/main/';
const pluginDir = 'plugins/sensei';
const skillDir = 'skills/sensei';

export const resources = [
  'references/loop.md',
  'references/configuration.md',
  'references/distribution.md',
  'references/scoring.md',
  'references/examples.md',
  'references/portability.md',
  'references/mcp-integration.md',
  'references/evaluation.md',
  'references/adapters.md',
  'references/test-templates/skill-init.md',
  'references/test-templates/jest.md',
  'references/test-templates/pytest.md',
  'references/test-templates/prompts.md',
  'references/test-templates/waza.md',
];

const included = new Set(['SKILL.md', ...resources]);
const upstreamOnly = new Set([
  'README.md',
  '.github/workflows/package-skill.yml',
  'docs/plans/2026-11-13-evidence-ladder-design.md',
]);

function rejectWindowsReparsePoints(root, output) {
  if (process.platform !== 'win32') return;
  const paths = new Set();
  for (const relative of ['LICENSE.txt', 'SKILL.md', ...resources, '.github/plugin/marketplace.json', ...upstreamOnly, pluginDir]) {
    let current = path.join(root, ...relative.split('/'));
    while (!paths.has(current)) {
      paths.add(current);
      const parent = path.dirname(current);
      if (parent === current) break;
      current = parent;
    }
  }
  const command = `
$ErrorActionPreference = 'Stop'
try {
  $request = [Console]::In.ReadToEnd() | ConvertFrom-Json
  function Check-Path([string]$p) {
    if ([IO.File]::Exists($p) -or [IO.Directory]::Exists($p)) {
      $attributes = [IO.File]::GetAttributes($p)
      if (($attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
        throw "Reparse point is not allowed: $p"
      }
    }
  }
  foreach ($p in $request.paths) { Check-Path $p }
  if ([IO.Directory]::Exists($request.output)) {
    $pending = [System.Collections.Generic.Stack[string]]::new()
    $pending.Push($request.output)
    while ($pending.Count -gt 0) {
      $dir = $pending.Pop()
      Check-Path $dir
      foreach ($entry in [IO.Directory]::EnumerateFileSystemEntries($dir)) {
        Check-Path $entry
        if ([IO.Directory]::Exists($entry)) { $pending.Push($entry) }
      }
    }
  }
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}`;
  const powershell = process.env.SystemRoot
    ? path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    : 'powershell.exe';
  const result = spawnSync(powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', command], {
    input: JSON.stringify({ paths: [...paths], output }),
    encoding: 'utf8',
    windowsHide: true,
  });
  if (result.error || result.status !== 0) {
    throw new Error(`Windows reparse-point preflight failed: ${result.error?.message ?? result.stderr.trim()}`);
  }
}

function comparablePath(value) {
  const resolved = path.resolve(value).replace(/^\\\\\?\\/, '');
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function safePath(value, allowMissing = false) {
  const absolute = path.resolve(value);
  const parsed = path.parse(absolute);
  const parts = absolute.slice(parsed.root.length).split(path.sep).filter(Boolean);
  let current = parsed.root;
  for (let index = 0; index < parts.length; index++) {
    current = path.join(current, parts[index]);
    let stat;
    try {
      stat = lstatSync(current);
    } catch (error) {
      if (allowMissing && error.code === 'ENOENT') return;
      throw error;
    }
    if (stat.isSymbolicLink() || comparablePath(realpathSync.native(current)) !== comparablePath(current)) {
      throw new Error(`Symbolic link, junction, or redirected path is not allowed: ${current}`);
    }
    if (index < parts.length - 1 && !stat.isDirectory()) {
      throw new Error(`Not a directory: ${current}`);
    }
  }
}

function readRegular(root, relative) {
  const file = path.join(root, ...relative.split('/'));
  safePath(file);
  if (!lstatSync(file).isFile()) throw new Error(`Not a regular file: ${relative}`);
  return readFileSync(file, 'utf8').replace(/\r\n?/g, '\n');
}

function replaceRequired(text, before, after, file) {
  if (!text.includes(before) || text.indexOf(before) !== text.lastIndexOf(before)) {
    throw new Error(`Expected exactly one adaptation in ${file}: ${before}`);
  }
  return text.replace(before, after);
}

function installedCommands(text, file) {
  const command = /npm run (?:--silent )?tokens -- /g;
  if (!command.test(text)) throw new Error(`Expected checkout CLI command in ${file}`);
  return text.replace(command, 'sensei ');
}

function adapt(file, text) {
  if (file === 'SKILL.md') {
    const frontmatter = text.match(/^---\n([\s\S]*?)\n---\n/);
    if (!frontmatter || !/^name: sensei$/m.test(frontmatter[1])) {
      throw new Error('Expected portable sensei frontmatter in SKILL.md');
    }
    text = replaceRequired(text,
      '   From the Sensei checkout, pass the target repository root and a path relative\n   to it: ',
      '   From the target workspace, check that the separately installed `sensei` CLI\n' +
      '   is on PATH with `sensei --help`. If unavailable, follow the verified GitHub\n' +
      '   Release install in [distribution](references/distribution.md) and stop CLI\n' +
      '   steps until it is installed. The plugin does not fetch or install the CLI.\n' +
      '   Pass the target repository root and a path relative to it: ', file);
    return installedCommands(text, file);
  }
  if (file === 'references/configuration.md') {
    text = replaceRequired(text, 'From a current checkout with script dependencies installed:',
      'From the target workspace with the separately installed `sensei` CLI on PATH:', file);
    return installedCommands(text, file);
  }
  if (file === 'references/examples.md') {
    text = replaceRequired(text,
      'When Sensei is installed separately from the target project, run from the Sensei\ncheckout and pass the target root plus paths relative to it:',
      'With the separately installed `sensei` CLI on PATH, run from the target workspace\nand pass the target root plus paths relative to it:', file);
    return installedCommands(text, file);
  }
  if (file === 'references/test-templates/skill-init.md') {
    text = replaceRequired(text,
      'Run these commands from the Sensei checkout and set `target_root` to the target\nrepository\'s absolute path.',
      'Run these commands with the separately installed `sensei` CLI on PATH and set\n`target_root` to the target repository\'s absolute path.', file);
    return installedCommands(text, file);
  }
  if (file === 'references/scoring.md') {
    text = replaceRequired(text,
      '| `checks` | Optional Sensei authoring suggestions, informed in part by [SkillsBench](skillsbench.md) |',
      '| `checks` | Optional Sensei authoring suggestions |', file);
    text = replaceRequired(text, '### SkillsBench-informed checks\n',
      '### Advisory checks\n', file);
    text = replaceRequired(text,
      'When running from\na Sensei checkout against a separate target repository, add\n`--root <target-repo>` and pass positional paths relative to that root.',
      'When running the separately installed `sensei` CLI, add `--root <target-repo>`\nand pass positional paths relative to that root.', file);
    return installedCommands(text, file);
  }
  if (file === 'references/loop.md') return installedCommands(text, file);
  if (file === 'references/test-templates/jest.md') {
    return text.replace(/^```typescript\n[\s\S]*?^```/gm, block =>
      block.includes('const shouldNotTriggerPrompts = [')
        ? block.replace(/^ {2}$(?=\n  \/\/ (?:Near-miss requests|Single operations|Other platforms\/tools))/gm, '')
        : block);
  }
  if (file === 'references/test-templates/prompts.md') {
    return text.replace(/^```python\n[\s\S]*?^```/gm, block =>
      block.includes('def parse_prompts(skill_name: str) -> dict:')
        ? block
          .replace(/^ {4}$(?=\n    (?:# Extract "(?:Should Trigger|Should NOT Trigger)" section|# Extract MCP routing info|return \{))/gm, '')
          .replace(/^( {8}r"## Should (?:NOT )?Trigger\\n\\n[^\n]*",) \n( {8}content,) $/gm, '$1\n$2')
        : block);
  }
  // Distribution and evaluation include explicitly checkout-only build/source examples.
  return text;
}

function rewriteTarget(root, source, target) {
  const wrapped = target.startsWith('<') && target.endsWith('>');
  const original = wrapped ? target.slice(1, -1) : target;
  if (!original || original.startsWith('#')) return target;
  const scheme = original.match(/^([a-z][a-z0-9+.-]*):/i);
  if (scheme && !/^[a-z]:[\\/]/i.test(original)) {
    if (/^(https?|mailto)$/i.test(scheme[1])) return target;
    throw new Error(`Unsupported link scheme in ${source}: ${original}`);
  }
  const match = original.match(/^([^?#]*)([?#][\s\S]*)?$/);
  let pathname;
  try {
    pathname = decodeURIComponent(match[1]);
  } catch {
    throw new Error(`Invalid link encoding in ${source}: ${original}`);
  }
  if (!pathname || pathname.includes('\\') || pathname.startsWith('/') || /^[a-z]:/i.test(pathname)) {
    throw new Error(`Invalid relative link in ${source}: ${original}`);
  }
  const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(source), pathname));
  if (resolved === '..' || resolved.startsWith('../')) {
    throw new Error(`Escaping relative link in ${source}: ${original}`);
  }
  if (!included.has(resolved) && !upstreamOnly.has(resolved)) {
    throw new Error(`Unknown relative link in ${source}: ${original}`);
  }
  readRegular(root, resolved);
  if (included.has(resolved)) return target;
  const url = `${upstream}${resolved.split('/').map(encodeURIComponent).join('/')}${match[2] ?? ''}`;
  return wrapped ? `<${url}>` : url;
}

function rewriteLinks(root, source, text) {
  // Rewrite only single-line Markdown links and definitions. Reject multiline
  // labels, attributed HTML tags, and line-start HTML openers outside fenced
  // blocks and inline code. Indented code is not recognized. Resource-like
  // multiline code spans in ambiguous blocks fail closed too.
  function rejectUnsupported(block) {
    const labels = [];
    for (let index = 0; index < block.length;) {
      if (block[index] === '\\' && index + 1 < block.length) {
        index += 2;
        continue;
      }
      if (block[index] === '`') {
        const run = block.slice(index).match(/^`+/)[0];
        let next = index + run.length;
        while ((next = block.indexOf('`', next)) !== -1) {
          const candidate = block.slice(next).match(/^`+/)[0];
          next += candidate.length;
          if (candidate === run) break;
        }
        if (next !== -1) {
          const span = block.slice(index, next);
          if (span.includes('\n') && /(?:\[|<[a-z])/i.test(span)) {
            const ambiguous = block.slice(0, next).split('\n').some(line => {
              const trimmed = line.trimStart();
              return trimmed && (!/^[a-z0-9]/i.test(trimmed) || /^\d{1,9}[.)](?:\s|$)/.test(trimmed));
            });
            if (ambiguous) throw new Error(`Unsupported ambiguous multiline code span in ${source}`);
          }
        }
        index = next === -1 ? index + run.length : next;
        continue;
      }
      if (block[index] === '<') {
        const tag = block.slice(index).match(/^<[a-z][a-z0-9-]*(?=\s|\/?>)/i);
        const lineStart = block.lastIndexOf('\n', index - 1) + 1;
        if (tag && (/\s/.test(block[index + tag[0].length] ?? '') ||
            /^ {0,3}$/.test(block.slice(lineStart, index)))) {
          throw new Error(`Unsupported raw HTML tag in ${source}`);
        }
      }
      if (block[index] === '[') labels.push(index);
      if (block[index] === ']' && labels.length) {
        const start = labels.pop();
        if (block[index + 1] === '(' && block.slice(start, index).includes('\n')) {
          throw new Error(`Unsupported multiline Markdown link in ${source}`);
        }
      }
      index++;
    }
  }
  let pending = [];
  let guardFence = null;
  for (const line of text.split('\n')) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (marker || (!guardFence && !line.trim())) {
      rejectUnsupported(pending.join('\n'));
      pending = [];
      if (marker) {
        if (!guardFence) guardFence = marker[1];
        else if (marker[1][0] === guardFence[0] && marker[1].length >= guardFence.length) guardFence = null;
      }
    } else if (!guardFence) {
      pending.push(line);
    }
  }
  rejectUnsupported(pending.join('\n'));

  function inline(line) {
    let result = '';
    for (let index = 0; index < line.length;) {
      if (line[index] === '\\' && index + 1 < line.length) {
        result += line.slice(index, index + 2);
        index += 2;
        continue;
      }
      if (line[index] === '`') {
        const run = line.slice(index).match(/^`+/)[0];
        const closing = line.slice(index + run.length).match(/`+/g);
        if (closing?.includes(run)) {
          let end = index + run.length;
          while (end < line.length) {
            const next = line.indexOf('`', end);
            const candidate = line.slice(next).match(/^`+/)[0];
            end = next + candidate.length;
            if (candidate === run) break;
          }
          result += line.slice(index, end);
          index = end;
          continue;
        }
      }
      if (line[index] !== '[') {
        result += line[index++];
        continue;
      }
      let endLabel = index + 1;
      let brackets = 1;
      while (endLabel < line.length && brackets) {
        if (line[endLabel] === '\\') {
          endLabel += 2;
          continue;
        }
        if (line[endLabel] === '[') brackets++;
        if (line[endLabel] === ']') brackets--;
        endLabel++;
      }
      if (brackets || line[endLabel] !== '(') {
        result += line[index++];
        continue;
      }
      let start = endLabel + 1;
      while (line[start] === ' ' || line[start] === '\t') start++;
      let end = start;
      if (line[start] === '<') {
        end = line.indexOf('>', start + 1);
        if (end < 0) throw new Error(`Unclosed link destination in ${source}`);
        end++;
      } else {
        let parentheses = 0;
        while (end < line.length) {
          if (line[end] === '\\') {
            end += 2;
            continue;
          }
          if (line[end] === '(') parentheses++;
          if (line[end] === ')') {
            if (parentheses === 0) break;
            parentheses--;
          }
          if (/\s/.test(line[end]) && parentheses === 0) break;
          end++;
        }
        if (parentheses) throw new Error(`Unclosed link destination in ${source}`);
      }
      const remainder = line.slice(end).match(/^\s*(?:"[^"]*"|'[^']*'|\([^)]*\))?\s*\)/);
      if (!remainder) throw new Error(`Unclosed or unsupported Markdown link in ${source}`);
      const label = inline(line.slice(index + 1, endLabel - 1));
      result += `[${label}]` + line.slice(endLabel, start) +
        rewriteTarget(root, source, line.slice(start, end)) + remainder[0];
      index = end + remainder[0].length;
    }
    return result;
  }
  let fence = null;
  return text.split('\n').map(line => {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = null;
      return line;
    }
    if (fence) return line;
    if (/^ {0,3}>(?:[ \t]{0,4}>)*[ \t]{0,4}\[(?:\\.|[^\]\\])+\]:/.test(line)) {
      throw new Error(`Unsupported blockquoted link definition in ${source}`);
    }
    const definition = line.match(/^( {0,3}\[[^\]]+\]:\s*)(<[^>]+>|\S+)(.*)$/);
    if (definition) {
      return definition[1] + rewriteTarget(root, source, definition[2]) + definition[3];
    }
    if (/^ {0,3}\[[^\]]+\]:\s*$/.test(line)) {
      throw new Error(`Unsupported multiline link definition in ${source}`);
    }
    return inline(line);
  }).join('\n');
}

function validateCatalog(root) {
  const catalog = JSON.parse(readRegular(root, '.github/plugin/marketplace.json'));
  if (catalog.name !== 'sensei' || !catalog.owner || typeof catalog.owner.name !== 'string' ||
      !catalog.owner.name.trim() || !Array.isArray(catalog.plugins) || catalog.plugins.length !== 1 ||
      catalog.plugins[0].name !== 'sensei' || catalog.plugins[0].source !== './plugins/sensei') {
    throw new Error('Marketplace identity, owner, or plugin source does not match the Sensei plugin');
  }
}

function expectedFiles(root) {
  validateCatalog(root);
  const files = new Map([
    ['plugin.json', `${JSON.stringify({ $schema: schema, name: 'sensei' }, null, 2)}\n`],
    ['LICENSE.txt', readRegular(root, 'LICENSE.txt')],
  ]);
  for (const source of included) {
    const content = rewriteLinks(root, source, adapt(source, readRegular(root, source)));
    files.set(`${skillDir}/${source}`, content);
  }
  return files;
}

function inspectOutput(output, expected) {
  safePath(output, true);
  const allowedDirs = new Set();
  for (const name of expected.keys()) {
    let parent = path.posix.dirname(name);
    while (parent !== '.') {
      allowedDirs.add(parent);
      parent = path.posix.dirname(parent);
    }
  }
  const seen = new Set();
  function walk(dir, relative = '') {
    for (const entry of readdirSync(dir)) {
      const name = relative ? `${relative}/${entry}` : entry;
      const full = path.join(dir, entry);
      safePath(full);
      const stat = lstatSync(full);
      if (stat.isDirectory()) {
        if (!allowedDirs.has(name)) throw new Error(`Unexpected plugin directory: ${name}`);
        walk(full, name);
      } else {
        if (!stat.isFile() || !expected.has(name)) throw new Error(`Unexpected plugin file: ${name}`);
        if (stat.nlink > 1) throw new Error(`Hard-linked plugin file is not allowed: ${name}`);
        seen.add(name);
      }
    }
  }
  try {
    if (!lstatSync(output).isDirectory()) throw new Error(`Plugin output is not a directory: ${output}`);
    walk(output);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return seen;
}

export function generateCopilotPlugin(root, { check = false } = {}) {
  root = path.resolve(root);
  const output = path.join(root, ...pluginDir.split('/'));
  rejectWindowsReparsePoints(root, output);
  const files = expectedFiles(root);
  const seen = inspectOutput(output, files);
  if (check) {
    for (const [name, content] of files) {
      if (!seen.has(name)) throw new Error(`Missing plugin file: ${name}`);
      const full = path.join(output, ...name.split('/'));
      if (!readFileSync(full).equals(Buffer.from(content, 'utf8'))) {
        throw new Error(`Stale plugin file: ${name}`);
      }
    }
    return;
  }
  for (const [name, content] of files) {
    const full = path.join(output, ...name.split('/'));
    safePath(full, true);
    mkdirSync(path.dirname(full), { recursive: true });
    safePath(full, true);
    writeFileSync(full, content, 'utf8');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--check')) {
    console.error('Usage: node scripts/generate-copilot-plugin.mjs [--check]');
    process.exitCode = 1;
  } else {
    try {
      generateCopilotPlugin(process.cwd(), { check: args[0] === '--check' });
      console.log(args.length ? 'Copilot plugin is current.' : 'Generated Copilot plugin.');
    } catch (error) {
      console.error(`Copilot plugin generation failed: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
