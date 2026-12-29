# Sensei

> "A true master teaches not by telling, but by refining." - The Skill Sensei

Sensei is an evidence engine for [Agent Skills](https://agentskills.io/specification.md).
It validates portable frontmatter, checks host compatibility, analyzes the full
skill resource graph, suggests authoring improvements with the
[Ralph loop pattern](references/loop.md), and optionally measures observed host
behavior against a baseline.

**Specification versus advice:** `score` keeps portable diagnostics in `specChecks`
and optional Sensei recommendations in `checks`, including license/version suggestions.
Additive `findings` and `profiles` distinguish portable specification, host
compatibility, information architecture, behavioral evidence, safety/supply
chain, and lifecycle health.
The standard requires only `name` and `description`; 150 characters, 60 words,
`WHEN:`, type prefixes, and the 500-token target are heuristics, not normative rules.
Static scores and proof artifacts are neither observed activation nor security audits.
Unavailable evidence stays `unknown`; it never becomes a success-shaped default.
See [scoring](references/scoring.md) and [host portability](references/portability.md)
for constraints, runtime limitations, and the separately owned Copilot extension work in [#5](https://github.com/spboyer/sensei/pull/5).

## Table of Contents

- [Overview](#overview)
- [Install](#install)
- [Quick Start](#quick-start)
- [Distribution and Release Status](#distribution-and-release-status)
- [Prerequisites](#prerequisites)
- [How It Works](#how-it-works)
- [Evidence Profiles](#evidence-profiles)
- [Repository Analysis](#repository-analysis)
- [Configuration](#configuration)
- [Scoring Criteria](#scoring-criteria)
- [Examples](#examples)
- [Troubleshooting](#troubleshooting)
- [Contributing](#contributing)

## Contributor workflow

Implement changes directly. Each PR gets one independent agent-run review from a
confirmed different model family, in addition to required repository reviews. Use
`gpt-6.2-sol` for MAI-family authors and `mai-code-2` otherwise. Record both actual
models in the PR. See [the contributor policy](AGENTS.md#direct-implementation-and-review).

The Sensei Project monitors work. The Project and maintainers own issue intake
and assignment.

---

## Overview

### The Problem

Skills can have valid frontmatter and still fail in practice. Common issues include:

- **No triggers** - Agent doesn't know when to activate the skill
- **Ambiguous scope** - Similar skills compete for the same request
- **Vague descriptions** - Length alone does not establish useful context
- **Token bloat** - Oversized skills waste context window
- **Broken resources** - Missing, escaping, deep, or orphaned references undermine progressive disclosure
- **Unproven behavior** - Static prose looks good without improving routing or task quality
- **Hidden risk** - Scripts, permissions, dependencies, and release state are not captured by a frontmatter score

### The Solution

Sensei implements the "Ralph Wiggum" technique:
1. **Read** - Load the skill's current state and token count
2. **Score** - Evaluate portable compliance and the selected host profile
3. **Improve** - Clarify positive scope and test close near-misses
4. **Verify** - Run tests to ensure changes work
5. **Check Tokens** - Analyze token usage, gather suggestions
6. **Analyze** - Check the resource graph, scripts, trust boundaries, and lifecycle evidence
7. **Summary** - Display before/after findings and evidence limits
8. **Prompt** - Ask user: Commit, Create Issue, or Skip?
9. **Repeat** - Until the intended gates and tests pass

---

## Install

### Copilot CLI plugin (recommended)

```bash
copilot plugin marketplace add spboyer/sensei
copilot plugin install sensei@sensei
```

The plugin carries the skill and references only: no Node.js or npm, and no
engine. CLI-backed steps (`score`, `analyze`, `check`) need a separately installed
`sensei` on `PATH`; use the
[checksum-verified install](references/distribution.md#install-the-sensei-engine)
or stop those steps. For tags that predate the plugin, such as `v1.6.4`, use
the Git fallback below with that tag. Verify and remove:
[distribution](references/distribution.md#copilot-cli-plugin).

> **Duplicate skills:** the first `sensei` found wins, so a personal or project
> copy (Git clone or `npx`) silently shadows the plugin. Check `source` and `path`
> in `copilot skill list --json`; remove or rename the other copy yourself.

### Git checkout (fallback)

Needs only Git. Copilot discovers the skill because the clone directory is `sensei`
inside a skills folder. `git clone` refuses a non-empty destination, so an existing
install is never overwritten.

**Personal skills** (all projects):

```bash
mkdir -p "$HOME/.copilot/skills"
git clone https://github.com/spboyer/sensei.git "$HOME/.copilot/skills/sensei"
```

```powershell
New-Item -ItemType Directory -Force "$HOME\.copilot\skills" | Out-Null
git clone https://github.com/spboyer/sensei.git "$HOME\.copilot\skills\sensei"
```

**Project skills** (run from the consuming project's root):

```bash
mkdir -p .github/skills
git clone https://github.com/spboyer/sensei.git .github/skills/sensei
```

```powershell
New-Item -ItemType Directory -Force ".github\skills" | Out-Null
git clone https://github.com/spboyer/sensei.git ".github\skills\sensei"
```

**Pinned release** (add `--branch v1.8.0 --depth 1` to either command):

```bash
git clone --branch v1.8.0 --depth 1 https://github.com/spboyer/sensei.git "$HOME/.copilot/skills/sensei"
```

```powershell
git clone --branch v1.8.0 --depth 1 https://github.com/spboyer/sensei.git "$HOME\.copilot\skills\sensei"
```

**Optional:** `npx skills add spboyer/sensei`. This npm-hosted installer fetches
the skill content from GitHub; it is separate from the `@spboyer/sensei` npm CLI,
which may lag GitHub releases.

**Source CLI** (optional; needs Node.js 22.12.0+ in 22.x, 24.x, or 26.0.0+). Run in
a clone of the repository. Dependencies come from npm, but nothing from Sensei's
own npm publication is used:

```bash
git clone https://github.com/spboyer/sensei.git
cd sensei
npm ci --prefix scripts
npm run build
node scripts/dist/tokens/cli.js score .
```

---

## Quick Start

### Using with Copilot CLI

#### Single Skill
```
Run sensei on my-skill-name
```

#### Single Skill (Fast Mode)
```
Run sensei on my-skill-name --fast
```

#### Multiple Skills
```
Run sensei on skill-a, skill-b, skill-c
```

#### All Low-Adherence Skills
```
Run sensei on all Low-adherence skills
```

#### All Skills
```
Run sensei on all skills
```

#### GEPA Mode (Deep Optimization)
```
Run sensei on my-skill-name --gepa
Run sensei score my-skill-name
```

Score-only mode runs without LLM calls.

### External Integration Modes

GitHub is the primary distribution channel. Pin release and Action tags; npm is
an optional channel and may lag.

#### CLI from a GitHub Release

```powershell
$package = 'https://github.com/spboyer/sensei/releases/download/v1.8.0/spboyer-sensei-1.8.0.tgz'
npm install --global $package
sensei score .
sensei score . --profile=copilot
sensei analyze skills/my-skill --root .
sensei check --root . --config .token-limits.json --strict
```

`--root` resolves paths; `--profile` selects portable or Copilot frontmatter;
`--config` selects limits; `--emit-proof` writes `sensei-audit.md`;
`.sensei.json` enables repo policy. The release page also includes the committed
source bundle, provenance JSON, and checksum manifests.

Invalid limits or an incomplete check fail even without `--strict`. See
[token limits configuration](references/configuration.md#token-limits) for
fallback behavior and how JSON reports indicate incomplete scans. The `count`
and `suggest` commands also exit 1 when discovery or file reads are incomplete;
their table/text output identifies the unreadable count, and JSON adds
`complete`, `discoveredFiles`, `failedFiles`, and `errors` fields while retaining
any results from readable files.

Use `sensei check --expect expected-files.txt` to assert that a scan covers a
checked-in inventory independent of discovery. The UTF-8 list is resolved from
`--root` and contains one root-relative file path per line. A leading BOM is
stripped; invalid UTF-8 exits 1 with an error on stderr and no report, even with
`--format=json`. Missing entries make the scan incomplete even without
`--strict`; extra discovered files are
still checked. JSON adds `expectedFiles` (the unique count) and `missingFiles`.

#### GitHub Action

```yaml
steps:
  - uses: actions/checkout@v4
  - uses: spboyer/sensei@v1.8.0
    with:
      command: check
      root: .
      path: .
      config: .token-limits.json
      strict: 'true'
```

To check against an inventory, set the optional `expect` input
to your inventory path (for example, `expect: expected-files.txt`).

#### Library API

```ts
import { scoreSkillContent } from '@spboyer/sensei/score';
import { parseFrontmatter } from '@spboyer/sensei/parse';
import { checkNameCompliance } from '@spboyer/sensei/checks';
import { analyzeSkillRepository } from '@spboyer/sensei/analyze';

const result = scoreSkillContent(renderedSkillMarkdown, {
  path: 'skills/my-skill',
  moduleCount: 2,
  profile: 'copilot'
});
const repositoryReport = analyzeSkillRepository('skills/my-skill', { repositoryRoot: '.' });
const frontmatter = parseFrontmatter(renderedSkillMarkdown);
checkNameCompliance(frontmatter?.name ?? '');
```

`path` is metadata; `moduleCount` defaults to `0`. `parseFrontmatter` returns
`null` for absent/unclosed delimiters, and optional `errors` for invalid delimited
YAML. Nested metadata and scalar types are preserved; inspect diagnostics before
using typed convenience fields.

---

### Optional Behavioral Evaluation

```bash
npm run --silent tokens -- eval manifest.json --root=/path/to/project --format=json
```

Run from a current Sensei checkout with script dependencies installed.
Compare repeated positive, near-miss, sibling-collision, and held-out host
observations against a without-skill or prior-version baseline. Assertions can
inspect output, JSON shape, artifacts, tool trajectories, or trusted executable
checks. Improvement claims require an explicit positive lift threshold.
Unavailable evidence cannot pass; GEPA keyword fitness is not observed activation.
No provider or Python dependency is added. See the
[trusted adapter contract, exit codes, and protocol smoke test](references/evaluation.md).

## Evidence Profiles

Sensei does not collapse unlike evidence into one grade.

| Profile | What it establishes |
|---|---|
| Portable specification | Agent Skills frontmatter compliance against commit-pinned upstream fixtures |
| Host compatibility | Portable or Copilot host fields without mislabeling extensions as portable |
| Information architecture | Resource pointers, progressive disclosure, workflow criteria, and advisory sprawl signals |
| Behavioral evidence | Observed activation, routing metrics, task assertions, trajectories, variance, and baseline lift |
| Safety and supply chain | Path containment, script capability surface, dependency locks, permissions, and resource limits |
| Lifecycle health | Ownership, changelog, eval coverage, mirrors, versions, and release evidence |

Every normalized finding reports `pass`, `fail`, `warning`, `unknown`, or
`not-applicable`, plus its basis, evidence level, remediation, and limitations.
The legacy `specChecks` and `checks` arrays remain available.

## Repository Analysis

```bash
sensei analyze skills/my-skill --root . --format=json
```

`analyze` builds a contained manifest for `SKILL.md`, references, assets,
scripts, and linked repository resources. It checks Markdown and Copilot
`#file:` references, reference depth, symlinks, aggregate MCP resource limits,
script readiness and capability signals, dependency locks, ownership,
changelog, and skill-specific eval evidence. Static findings preserve explicit
limitations and do not certify runtime safety.

### GEPA Commands

```bash
uv run scripts/src/gepa/auto_evaluator.py score --skill my-skill --skills-dir skills --tests-dir tests
```

Score-only mode needs no GEPA installation. For optimization, see
[installing and running the hash-locked GEPA environment](references/configuration.md#optional-gepa-optimization).
Optimization requires model access and measures keyword/proxy fitness, not whether
a host loaded a skill.

### Workflow prompt flags (not token CLI options)

| Flag | Description |
|------|-------------|
| `--fast` | Skip tests for faster iteration |
| `--gepa` | Use GEPA evolutionary optimization instead of template-based improvements |
| `--skip-integration` | Skip integration tests (unit + trigger tests only) |

> ⚠️ **Note:** Using `--fast` speeds up the loop significantly but may miss issues. Consider running full tests before final commit.

---

## Distribution and Release Status

Version **1.8.0** lets you check that a scan covers a checked-in Markdown
inventory with `check --expect` or the GitHub Action's `expect` input. See the
[changelog](https://github.com/spboyer/sensei/blob/main/CHANGELOG.md) for the full
release notes.
GitHub is the authoritative release channel. Each release includes a compiled
CLI tarball, source archive, provenance JSON, and checksums. npm is optional and
may remain behind until its trusted-publisher binding is configured.
The npm publish workflow checks out and verifies the selected release tag and
its package version before building, using Node 22.14.0 and npm 11.5.1.
Run `node --test .github/scripts/publish-workflow.test.mjs` for its
non-publishing regression checks.

[GitHub Release assets](references/distribution.md) include
`spboyer-sensei-<version>.tgz`, `sensei.tar.gz`, `source.json`, `SHA256SUMS`,
and `RELEASE-SHA256SUMS`. Release assets do not expire. Workflow artifacts
retain the source bundle for 30 days. Neither path updates downstream dotfiles
automatically.

## Prerequisites

### Required

1. **Node.js 22.x (22.12.0+), 24.x, or 26.0.0+** - For the `sensei` engine, source CLI, and contributor toolchain; not the plugin
   ```bash
   node --version
   ```

2. **Git** - For commits and comparisons
   ```bash
   git --version
   ```

### Optional

3. **Test Framework** - Jest, pytest, or similar for trigger tests

4. **Python 3.10+**, **uv**, and **GEPA** - Optional proxy-based optimization

### Installation

#### Skill Installation

See [Install](#install) for plugin and Git commands. The personal location is not a guarantee
of cloud availability; check the [surface/location matrix](references/portability.md)
and [source bundles](references/distribution.md). To run the bundled token CLI from
a Git-checkout skill, restore its dependencies first:

```bash
cd ~/.copilot/skills/sensei && npm ci --prefix scripts
```

#### Install the CLI from a GitHub Release

For CLI use without npm registry publication. This one-line form skips the
[checksum check](references/distribution.md#install-the-sensei-engine):

```bash
npm install --global https://github.com/spboyer/sensei/releases/download/v1.8.0/spboyer-sensei-1.8.0.tgz
sensei check .
```

#### Verify Installation

```bash
# Git checkout
cd ~/.copilot/skills/sensei && npm run tokens -- check
# Engine
sensei check .
```

---

## How It Works

### The Ralph Loop

Read the skill and tests, count baseline tokens, then validate YAML and portable
fields with `npm run tokens -- score <skill-dir>`. Review optional authoring
suggestions separately. Scaffold missing tests, clarify positive scope, and test
realistic prompts plus close near-misses. GEPA mode optionally proposes changes
using proxy fitness, not observed activation.

Run the target project's tests and `npm run tokens -- check <skill-dir>/SKILL.md`.
Configured token warnings are separate from optimization suggestions. Summarize
changes, test evidence, token deltas, and remaining recommendations. Ask whether
to commit, create an issue, or skip without discarding edits unasked. Repeat until
the advisory target and tests pass, or report a timeout after five iterations.
See the [detailed loop](references/loop.md) for framework-specific guidance.

### Batch Processing

When running on multiple skills:
1. Skills are processed sequentially
2. Each skill goes through the full loop
3. User prompted after each skill: Commit, Create Issue, or Skip
4. Summary report at the end shows all results

---

## Configuration

| Setting | Default | Description |
|---------|---------|-------------|
| Skills directory | `skills/` or `.github/skills/` | Where SKILL.md files live |
| Tests directory | `tests/` | Where test files live |
| Max iterations | 5 | Per-skill iteration limit before moving on |
| Target score | Medium-High | Advisory workflow target |
| Token soft limit | 500 | SKILL.md target token count |
| Token check limit | `.token-limits.json` | Configurable local threshold; spec recommends <5000 |
| User prompt | After each skill | Commit, Create Issue, or Skip |
| Continue on failure | Yes | Process remaining skills if one fails |

### Custom Paths

Override defaults in your prompt:
```
Run sensei on my-skill with skills in src/ai/skills/ and tests in spec/
```

---

## Scoring Criteria

### Adherence Levels

This is the workflow's authoring rubric, not a computed CLI level. The CLI
reports individual static checks. Do not pad descriptions to hit a minimum length.

| Level | Description | Criteria |
|-------|-------------|----------|
| **Low** | Vague description | Purpose or scope unclear |
| **Medium** | Has trigger keywords | Purpose recognizable, routing ambiguous or noisy |
| **Medium-High** | Has WHEN: or USE FOR: | "WHEN:" (preferred) or "USE FOR:" with ≤60 words; negative clauses such as "DO NOT USE FOR:" don't count |
| **High** | Routing clarity | Medium-High + useful routing guidance (INVOKES/FOR SINGLE OPERATIONS) |

### Rule-Based Checks

1. **Name validation**
   - Lowercase ASCII letters, digits, and hyphens; no leading/trailing or consecutive hyphens
   - Matches directory name
   - ≤ 64 characters

2. **Description length**
   - No specification minimum beyond non-empty; do not pad short useful descriptions
   - Maximum: 1024 characters (spec limit)

3. **Trigger phrases**
   - Contains "WHEN:", "USE FOR:", or "Use this skill when"
   - Negative clauses ("DO NOT USE FOR:", "DON'T USE FOR:", "NOT FOR:", "DO NOT USE WHEN:") don't satisfy the trigger-format convention
   - Lists specific keywords and phrases

4. **Scope boundaries** (evaluate on the target host)
   - Prefer concise positive routing by default
   - Test negative boundaries as near-miss prompts; no mandatory exclusion syntax

5. **Routing clarity** (for High score)
   - Skill type prefix: `**WORKFLOW SKILL**`, `**UTILITY SKILL**`, or `**ANALYSIS SKILL**`
   - `INVOKES:` lists tools/MCP servers the skill calls
   - `FOR SINGLE OPERATIONS:` guidance for when to bypass skill

### Target: Medium-High

For this advisory target, aim for:
- ✅ Clear intent and scope without padding
- ✅ Explicit trigger phrases ("WHEN:" preferred, or "USE FOR:")
- ✅ Description ≤ 60 words
- ✅ SKILL.md < 500 tokens (soft limit, monitored)

### Target: High (with routing)

To reach High, add routing clarity:
- ✅ All Medium-High criteria
- ✅ Skill type prefix (`**WORKFLOW SKILL**`, etc.)
- ✅ `INVOKES:` listing tools/MCP servers used
- ✅ `FOR SINGLE OPERATIONS:` bypass guidance

### MCP Integration Checks

For skills that invoke MCP tools, review this authoring checklist from
[MCP Integration Patterns](references/mcp-integration.md). It is not a computed CLI sub-score:

| Check | Purpose |
|-------|---------|
| **MCP Tools Used table** | Documents tool dependencies in skill body |
| **Prerequisites section** | Lists required tools and permissions |
| **CLI fallback pattern** | Provides fallback when MCP unavailable |
| **Name collision review** | Compare skill names with actual installed tool names |

See [references/mcp-integration.md](references/mcp-integration.md) for detailed patterns.

### Token Budget

- **SKILL.md:** < 500 tokens (soft), < 5000 (hard)
- **references/*.md:** < 2000 tokens each
- Score skill: `npm run tokens -- score [dir]`
- Check with: `npm run tokens -- check`
- Get suggestions: `npm run tokens -- suggest`

---

## Examples

### Before: Low Adherence

```yaml
---
name: pdf-processor
description: 'Process PDF files for various tasks'
---
```

**Problems:**
- No trigger phrases
- Scope is not specific enough to distinguish nearby tasks
- Agent doesn't know when to activate

### After: Medium-High Adherence

```yaml
---
name: pdf-processor
description: "Extract, rotate, merge, and split PDF files. WHEN: \"extract PDF text\", \"rotate PDF pages\", \"merge PDFs\", \"split PDF\", \"PDF to text\"."
---
```

**Improvements:**
- ~160 characters (informative but under limit)
- Clear description of purpose
- Explicit WHEN: trigger phrases with distinctive quoted strings

### After: High Adherence (with routing)

```yaml
---
name: azure-deploy
description: "**WORKFLOW SKILL** - Deploy prepared Azure applications. WHEN: \"deploy to Azure\", \"azd up\", \"publish to Azure\". INVOKES: Azure deployment tools. FOR SINGLE OPERATIONS: use the deployment CLI directly."
---
```

**High score achieved with:**
- Skill type prefix (`**WORKFLOW SKILL**`)
- `INVOKES:` lists MCP tools used
- `FOR SINGLE OPERATIONS:` guides when to bypass skill

### Test Updates

**Before (empty):**
```javascript
const shouldTriggerPrompts = [];
const shouldNotTriggerPrompts = [];
```

**After:**
```javascript
const shouldTriggerPrompts = [
  'Extract text from this PDF',
  'Rotate this PDF 90 degrees',
  'Merge these PDF files together',
  'Split this PDF into pages',
  'Convert PDF to text',
];

const shouldNotTriggerPrompts = [
  'Create a new PDF document',
  'Extract images from this PDF',
  'OCR this scanned document',
  'What is the weather today?',
  'Help me with AWS S3',
];
```

---

## Troubleshooting

### Tests Failing After Improvement
Use realistic in-scope prompts and close near-misses derived from intended scope.
Do not merely mirror literal keywords or add negative frontmatter syntax to satisfy tests.

### Skill Not Reaching Target Score
Separate spec failures (such as description >1024 characters) from optional
recommendations. Investigate overlapping scope with real host observations.

### Rolling Back Changes
```bash
git reset --soft HEAD~1  # Undo last commit
```

---

## Contributing

### Running Validation

From the repository root, restore the locked tooling dependencies with
`npm ci --prefix scripts`, then run `npm run validate` for the TypeScript build,
test type-check, unused export check, Vitest suite, and explicit Node contract
tests. Validation fails if discovery is empty or any contract has no passing,
non-skipped tests.

Pull requests run the same gate on Ubuntu with Node.js 22 (`test`) and on
Windows with Node.js 24 (`test-windows`). The gate enforces
[full-commit action pins](AGENTS.md#updating-github-actions-pins) and runs
`npm run self-check` against Sensei's portable frontmatter and configured token
budgets; advisory findings do not fail the self-check. Separate CI jobs exercise
the offline GEPA scorer and install the [hash-locked optimizer
dependencies](references/configuration.md#optional-gepa-optimization) on Linux
and Windows with Python 3.10 through 3.12.

To type-check the tests without running them or emitting build output, run
`npm --prefix scripts run typecheck:tests`.
To verify just the installed npm artifact after that restore, run
`node --test scripts/packed-consumer.test.mjs`. It packs a disposable checkout
and installs the tarball offline; it does not build in or modify the source tree.

Property tests in `scripts/src/properties.test.ts` use `fast-check` with a fixed
seed and 100 generated cases per property for profile aggregation, quoted
frontmatter scalars, and path containment. A failure prints the counterexample
and a line such as `{ seed: 98, path: "3:1:1", endOnFailure: true }`. Replay
it locally with that seed and path, filtering to the failing test name:

```bash
cd scripts
SENSEI_PROPERTY_SEED=98 SENSEI_PROPERTY_PATH="3:1:1" npx vitest run src/properties.test.ts -t "rejects paths"
```

In PowerShell, set `$env:SENSEI_PROPERTY_SEED` and `$env:SENSEI_PROPERTY_PATH`
first. Omitting the path reruns the full seeded sequence.

Run `npm --prefix scripts run check:exports` to check unused TypeScript exports
under `scripts/src` offline after installing dependencies. Knip maps the root
`package.json` exports and bin to their TypeScript sources, preserving public
entry points and their re-exports without requiring in-repository callers.
Imports from `scripts/src/**/*.test.ts` count as uses; fixture files only count
as consumers when reached through those tests or another entry point.
The check reports unused exports by symbol and source path.

Remove unnecessary `export` modifiers instead of adding exceptions. For a
justified exception, add `{ "reason": "..." }` at `suppressions[path][kind][symbol]`
in `scripts/knip-exceptions.json`, using the exact repository-relative path,
issue kind, and symbol. Use this reviewed file rather than JSDoc suppressions.
Remove the entry when it no longer applies. To intentionally publish a symbol,
re-export it through an existing public module or add a documented package
subpath, then update the public API tests.

`npm run validate` also runs `node .github/scripts/import-boundary.mjs`, which
uses the TypeScript compiler API to reject core modules (`evidence.ts`,
`host-profiles.ts`, `repository-analysis.ts`, `paths.ts`, `errors.ts`, and
`scripts/src/evals/`) that import, re-export, or dynamically import code under
`scripts/src/tokens/commands/`, directly or through other local modules.
Commands may import core modules; move shared
helpers into a core module rather than adding exceptions.

### Improving the Sensei Skill

1. Edit `SKILL.md` for instruction changes
2. Edit `references/*.md` for documentation changes
3. Test tokens: `npm run tokens -- check`
4. Test on a sample skill before committing

### Plugin Packaging and Local Testing

Never hand-edit the generated Copilot plugin; regenerate and check it per
[plugin packaging](references/distribution.md#plugin-packaging). A checkout added
by absolute path registers as `sensei` too, so check
`copilot plugin marketplace list` first.

### Adding New Scoring Rules

1. Document the rule in `references/scoring.md`
2. Add examples in `references/examples.md`
3. Update scoring criteria in SKILL.md

### Adding Test Framework Support

1. Create template in `references/test-templates/{framework}.md`
2. Document usage in references/configuration.md

### Waza Trigger Tests

Sensei supports Waza-style trigger accuracy testing. See [the Waza test template](references/test-templates/waza.md).

### Reporting Issues

Open an issue with skill name, starting state, and `git log --oneline -10`.

---

## References

- [Ralph Loop Pattern](references/loop.md) - Sensei's iterative improvement workflow
- [Distribution](references/distribution.md) - Plugin install, engine releases, and source bundles
- [Behavioral Evaluation](references/evaluation.md) - Trusted adapters and observed evidence
- [Adapter Mappings](references/adapters.md) - Copilot/Vally and Promptfoo mappings
- [Aspire Pilot](docs/pilots/aspire-skills-2026-11-13.md) - Corpus results and false-positive controls
- [Host Portability](references/portability.md) - Installation and runtime differences
- [Anthropic Skills Documentation](https://support.anthropic.com/en/articles/12512198-how-to-create-custom-skills) - Writing guidance
- [MCP Integration Patterns](references/mcp-integration.md) - MCP integration best practices
- [Waza Trigger Test Template](references/test-templates/waza.md) - Skill trigger accuracy testing
- [GEPA](https://gepa-ai.github.io/gepa/) - Evolutionary optimization for skills
- [skill-creator](https://github.com/anthropics/skills/tree/main/skills/skill-creator) - For creating new skills from scratch

---

*Sensei - "The path to compliance begins with a single trigger."* 🥋
