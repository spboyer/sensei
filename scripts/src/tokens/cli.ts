#!/usr/bin/env node

/**
 * Sensei Token Management CLI
 *
 * Usage:
 *   sensei count [paths...]     Count tokens in markdown files
 *   sensei check [paths...]     Check files against token limits
 *   sensei suggest [paths...]   Get optimization suggestions
 *   sensei compare [refs...]    Compare tokens between git refs
 */

import { existsSync, realpathSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { count, check, suggest, compare, scoreSkill } from './commands/index.js';
import { getErrorMessage } from './commands/types.js';
import { resolvePathFromRoot, resolveRootDir } from './commands/utils.js';
import { detectRepoPolicy } from '../repo-policy.js';
import { writeProof, defaultProofPath } from '../proof.js';
import { reportEvalError, runEval } from '../evals/evaluate.js';
import { isHostProfile } from '../host-profiles.js';
import { analyzeSkillRepository } from '../repository-analysis.js';

function printHelp(): void {
  console.log(`
Sensei Token Management CLI

Usage:
  sensei <command> [options] [paths...]
  npx @spboyer/sensei <command> [options] [paths...]

Commands:
  count [paths...]     Count tokens in markdown files
  check [paths...]     Check files against token limits
  suggest [paths...]   Get optimization suggestions
  compare [refs...]    Compare tokens between git refs
  score [path]         Check portable frontmatter and suggest authoring improvements
  analyze [path]       Analyze the complete skill resource graph and repository evidence
  eval <manifest>      Run opt-in behavioral evaluation via an external adapter

Options:
  --format=<type>      Output format: json | table (default: table)
  --sort=<field>       Sort by: tokens | name | path (count only)
  --min-tokens=<n>     Filter files with less than n tokens (count only)
  --no-total           Hide total row (count only)
  --strict             Fail on exceeded limits (check only); incomplete scans always fail
  --expect=<file>      Require the scan to cover a file inventory (check only)
  --quiet              Suppress table output, not JSON or errors (check only)
  --root=<path>        Resolve paths and default config from this project root
  --config=<path>      Use a specific token limits JSON file
  --min-savings=<n>    Minimum savings to suggest (default: 10)
  --verbose            Show detailed suggestions
  --show-unchanged     Include unchanged files in comparison
  --emit-proof[=path]  (score) Write sensei-audit.md proof artifact (default: <skill>/sensei-audit.md)
  --no-repo-policy     (score) Ignore .sensei.json / AGENTS.md repo-local policy
  --profile=<name>     (score) Frontmatter profile: portable | copilot
                       eval supports --format=json|table and --root only
  --help, -h           Show this help message

Examples:
  sensei count                    Count all markdown files
  sensei count SKILL.md           Count specific file
  sensei count --format=json      Output as JSON
  sensei check --strict           Fail if limits exceeded
  sensei suggest                  Get optimization tips
  sensei compare HEAD~3           Compare with 3 commits ago
  sensei compare main feature     Compare two branches

Configuration:
  Create .token-limits.json in the project root or use --config.
  Invalid configurations always fail check and suggest. If no config is
  specified and .token-limits.json is absent, use built-in limits.
  Only "defaults" is required; "overrides" is optional:
  {
    "defaults": {
      "SKILL.md": 500,
      "references/**/*.md": 1000,
      "*.md": 2000
    },
    "overrides": {
      "README.md": 3000
    }
  }
`);
}

export function parseArgs(args: string[]): { command: string; paths: string[]; options: Record<string, unknown> } {
  const command = args[0] === '--help' || args[0] === '-h' ? 'help' : args[0] ?? 'help';
  const paths: string[] = [];
  const options: Record<string, unknown> = {};

  for (let i = 1; i < args.length; i++) {
    const arg = args[i];

    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--strict') {
      options.strict = true;
    } else if (arg === '--quiet') {
      options.quiet = true;
    } else if (arg === '--verbose') {
      options.verbose = true;
    } else if (arg === '--no-total') {
      options.showTotal = false;
    } else if (arg === '--show-unchanged') {
      options.showUnchanged = true;
    } else if (arg === '--emit-proof') {
      options.emitProof = true;
    } else if (arg.startsWith('--emit-proof=')) {
      options.emitProof = arg.slice(13);
    } else if (arg === '--no-repo-policy') {
      options.noRepoPolicy = true;
    } else if (arg.startsWith('--format=')) {
      options.format = arg.slice(9);
    } else if (arg.startsWith('--profile=')) {
      options.profile = arg.slice(10);
    } else if (arg.startsWith('--sort=')) {
      options.sort = arg.slice(7);
    } else if (arg.startsWith('--min-tokens=')) {
      options.minTokens = parseInt(arg.slice(13), 10);
    } else if (arg.startsWith('--min-savings=')) {
      options.minSavings = parseInt(arg.slice(14), 10);
    } else if (arg === '--root') {
      options.root = readOptionValue(args, ++i, '--root');
    } else if (arg.startsWith('--root=')) {
      options.root = arg.slice(7);
    } else if (arg === '--config') {
      options.config = readOptionValue(args, ++i, '--config');
    } else if (arg.startsWith('--config=')) {
      options.config = arg.slice(9);
    } else if (command === 'check' && arg === '--expect') {
      options.expect = readOptionValue(args, ++i, '--expect');
    } else if (command === 'check' && arg.startsWith('--expect=')) {
      const value = arg.slice('--expect='.length);
      if (!value) throw new Error('Missing value for --expect');
      options.expect = value;
    } else if (!arg.startsWith('-')) {
      paths.push(arg);
    } else if (command === 'eval') {
      options[arg] = true;
    } else {
      console.error(`Unknown option: ${arg}`);
      process.exit(1);
    }
  }

  return { command, paths, options };
}

function readOptionValue(args: string[], index: number, optionName: string): string {
  const value = args[index];
  if (!value || value.startsWith('-')) {
    throw new Error(`Missing value for ${optionName}`);
  }
  return value;
}

export function main(args = process.argv.slice(2)): void {
  let parsed: ReturnType<typeof parseArgs>;
  try {
    parsed = parseArgs(args);
  } catch (error) {
    if (args[0] !== 'eval') throw error;
    reportEvalError(error, args.includes('--format=json'));
    return;
  }
  const { command, paths, options } = parsed;

  if (options.help || command === 'help') {
    printHelp();
    return;
  }

  switch (command) {
    case 'eval':
      runEval(paths, options);
      break;

    case 'count':
      count(paths, options);
      break;

    case 'check':
      check(paths, options);
      break;

    case 'suggest':
      suggest(paths, options);
      break;

    case 'compare':
      compare(paths, options);
      break;

    case 'score': {
      const rootDir = resolveRootDir(typeof options.root === 'string' ? options.root : undefined);
      const skillDir = paths[0] ? resolvePathFromRoot(rootDir, paths[0]) : rootDir;
      if (!existsSync(skillDir) || !statSync(skillDir).isDirectory()) {
        console.error(`Error: Path does not exist or is not a directory: ${skillDir}`);
        process.exit(1);
      }
      const skillMdPath = join(skillDir, 'SKILL.md');
      if (!existsSync(skillMdPath) || !statSync(skillMdPath).isFile()) {
        console.error(`Error: No SKILL.md file found in: ${skillDir}`);
        process.exit(1);
      }
      const requestedProfile = typeof options.profile === 'string' ? options.profile : 'portable';
      if (!isHostProfile(requestedProfile)) {
        console.error(`Error: Unknown host profile "${requestedProfile}". Expected portable or copilot.`);
        process.exit(1);
      }
      const result = scoreSkill(skillDir, { profile: requestedProfile });
      const policy = options.noRepoPolicy
        ? { shortDescriptionsPreferred: false, source: null, evidence: null }
        : detectRepoPolicy(rootDir);

      let proofPath: string | undefined;
      if (options.emitProof) {
        const explicit = typeof options.emitProof === 'string' ? options.emitProof : undefined;
        proofPath = writeProof({
          skillDir,
          result,
          policy,
          outputPath: explicit ? resolvePathFromRoot(rootDir, explicit) : defaultProofPath(skillDir)
        });
      }

      if (options.format === 'json') {
        console.log(JSON.stringify({ ...result, repoPolicy: policy, proofPath }, null, 2));
      } else {
        console.log(`\n📊 Skill Score: ${result.skillPath}`);
        console.log(`   Complexity: ${result.complexity} | Tokens: ${result.tokenCount} | Modules: ${result.moduleCount}`);
        console.log(`   Host profile: ${result.hostProfile}`);
        console.log('   Static checks only; recommendations do not establish host activation or security.');
        if (policy.shortDescriptionsPreferred) {
          console.log(`   📐 Repo-local policy: short descriptions preferred (from ${policy.source})`);
        }
        if (proofPath) {
          console.log(`   📝 Proof artifact: ${proofPath}`);
        }
        console.log('');

        if (result.profiles) {
          console.log('  ── Evidence Profiles ──');
          for (const profile of result.profiles) {
            console.log(`  ${profile.profile}: ${profile.state}`);
          }
          console.log('');
        }

        if (result.specChecks.length > 0) {
          console.log('  ── Spec Compliance (agentskills.io portable frontmatter) ──');
          for (const check of result.specChecks) {
            const icon = check.status === 'ok' ? '✅' : check.status === 'optimal' ? '🌟' : '⚠️';
            console.log(`  ${icon} ${check.name}: ${check.message}`);
            if (check.evidence) {
              console.log(`     📎 ${check.evidence}`);
            }
          }
          console.log('');
        }

        console.log('  ── Advisory Checks (Sensei optional recommendations) ──');
        for (const check of result.checks) {
          const icon = check.status === 'ok' ? '✅' : check.status === 'optimal' ? '🌟' : '⚠️';
          console.log(`  ${icon} ${check.name}: ${check.message}`);
          if (check.evidence) {
            console.log(`     📎 ${check.evidence}`);
          }
        }
        console.log('');
      }
      break;
    }

    case 'analyze': {
      const rootDir = resolveRootDir(typeof options.root === 'string' ? options.root : undefined);
      const skillDir = paths[0] ? resolvePathFromRoot(rootDir, paths[0]) : rootDir;
      const report = analyzeSkillRepository(skillDir, { repositoryRoot: rootDir });
      if (options.format === 'json') {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(`\nSkill analysis: ${report.graph.entrypoint}`);
        console.log(`Resources: ${report.graph.resources.length}`);
        for (const profile of report.profiles) {
          console.log(`  ${profile.profile}: ${profile.state}`);
        }
        console.log('');
        for (const finding of report.findings.filter(item => item.state !== 'pass' && item.state !== 'not-applicable')) {
          console.log(`  [${finding.state}] ${finding.id}: ${finding.message}`);
        }
        console.log('');
      }
      break;
    }

    default:
      console.error(`Unknown command: ${command}`);
      console.error('Run "sensei help" for usage information.');
      process.exit(1);
  }
}

function isEntrypoint(): boolean {
  if (!process.argv[1]) {
    return false;
  }
  return realpathSync.native(fileURLToPath(import.meta.url)) === realpathSync.native(resolve(process.argv[1]));
}

if (isEntrypoint()) {
  try {
    main();
  } catch (error) {
    console.error(`Error: ${getErrorMessage(error)}`);
    process.exit(1);
  }
}
