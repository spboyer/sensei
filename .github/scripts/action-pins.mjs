import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(new URL('../../scripts/package.json', import.meta.url));
const { isAlias, isMap, isScalar, isSeq, LineCounter, parseDocument } = require('yaml');

function violations(source, path, composite) {
  const lineCounter = new LineCounter();
  const document = parseDocument(source, { lineCounter });
  if (document.errors.length) {
    return document.errors.map(error => `${path}: ${error.message}`);
  }

  const findings = [];
  function resolve(node) {
    if (!isAlias(node)) return node;
    const target = node.resolve(document);
    if (!target) {
      const { line } = lineCounter.linePos(node.range[0]);
      findings.push(`${path}:${line}: unresolved YAML alias ${node.source}`);
    }
    return target;
  }

  function check(node) {
    const step = resolve(node);
    if (!isMap(step) || !step.has('uses')) return;
    const field = step.get('uses', true);
    const value = resolve(field);
    const reference = isScalar(value) ? value.value : undefined;
    if (typeof reference === 'string' && (
      reference.startsWith('./') ||
      /^docker:\/\/[^\s@]+@sha256:[a-f0-9]{64}$/i.test(reference) ||
      /^[\w.-]+\/[\w.-]+(?:\/[^\s@]+)?@[a-f0-9]{40}$/i.test(reference)
    )) return;

    const { line } = lineCounter.linePos((isAlias(node) ? node : field ?? step).range[0]);
    findings.push(`${path}:${line}: ${String(reference)} must use a full commit SHA or Docker sha256 digest`);
  }

  function checkSteps(steps) {
    const sequence = resolve(steps);
    if (isSeq(sequence)) sequence.items.forEach(check);
  }

  if (composite) {
    const runs = resolve(document.get('runs', true));
    if (isMap(runs)) checkSteps(runs.get('steps', true));
  } else {
    const jobs = resolve(document.get('jobs', true));
    if (isMap(jobs)) {
      for (const { value } of jobs.items) {
        const job = resolve(value);
        check(job);
        if (isMap(job)) checkSteps(job.get('steps', true));
      }
    }
  }
  return findings;
}

export function checkActionPins(root = fileURLToPath(new URL('../../', import.meta.url))) {
  const workflows = readdirSync(join(root, '.github', 'workflows'), { withFileTypes: true })
    .filter(entry => entry.isFile() && /\.ya?ml$/.test(entry.name))
    .map(entry => `.github/workflows/${entry.name}`).sort();

  return ['action.yml', ...workflows].flatMap(path =>
    violations(readFileSync(join(root, path), 'utf8'), path, path === 'action.yml'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const findings = checkActionPins();
  if (findings.length) {
    console.error(findings.join('\n'));
    process.exitCode = 1;
  }
}
