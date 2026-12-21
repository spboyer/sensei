# AGENTS.md

Instructions for AI coding agents working with this repository.

## Direct implementation and review

Implement PR changes directly.
Every PR gets exactly one independent agent-run code review from a different model
family than the author, in addition to any reviews required by repository rules.
Use `gpt-6.2-sol` for MAI-family authors and `mai-code-2` for non-MAI authors.
The reviewer must not author the revision being reviewed.
Record the actual author and reviewer models in the PR.
If either actual model family is unknown or the reviewer selector was not
enforced, the review does not count.

## Overview

This is **Sensei**, an evidence engine for Agent Skills. It validates portable
frontmatter, checks host profiles, analyzes skill resource graphs, and optionally
compares observed behavior against a baseline. It follows the
[Agent Skills specification](https://agentskills.io/specification).

## Repository Structure

```
sensei/
├── SKILL.md              # Core skill (DO NOT add README-style content here)
├── README.md             # Human documentation
├── AGENTS.md             # This file - agent instructions
├── LICENSE.txt           # MIT license
├── package.json          # Root package for npm run tokens
├── .token-limits.json    # Custom token limits configuration
├── references/           # Progressive disclosure docs (loaded on-demand)
│   ├── scoring.md        # Scoring algorithm details
│   ├── mcp-integration.md # MCP tool integration patterns
│   ├── loop.md           # Ralph loop workflow
│   ├── examples.md       # Before/after transformations
│   ├── configuration.md  # Project config patterns
│   └── test-templates/   # Framework-specific test templates
│       ├── jest.md       # Jest test template
│       ├── pytest.md     # pytest test template
│       ├── waza.md       # Waza trigger test format
│       └── ...
└── scripts/              # TypeScript token management tools
    ├── package.json      # Dependencies (tsx, vitest, typescript)
    ├── tsconfig.json
    ├── vitest.config.ts
    └── src/
        ├── tokens/
        │   ├── cli.ts        # CLI entry point
        │   └── commands/
        │       ├── types.ts  # Interfaces, constants, utilities
        │       ├── utils.ts  # Config loading, file discovery
        │       ├── count.ts  # Token counting
        │       ├── check.ts  # Limit validation
        │       ├── suggest.ts # Optimization suggestions
        │       ├── compare.ts # Git-based comparison
        │       └── score.ts  # Advisory scoring
        ├── evidence.ts       # Normalized profiles, states, and evidence levels
        ├── host-profiles.ts  # Portable and host-specific validation
        ├── repository-analysis.ts # Contained resource and repository analysis
        ├── paths.ts          # Root-contained path resolution (core)
        ├── errors.ts         # Error message helper (core)
        ├── analyze.ts        # Public repository-analysis export
        ├── evals/            # Provider-neutral behavioral adapter protocol
        └── gepa/
            ├── auto_evaluator.py  # GEPA auto-evaluator CLI
            ├── requirements.in    # Direct optimizer dependencies
            └── requirements.txt   # Hash-locked optimizer environment
```

## Key Conventions

### SKILL.md Format

The `SKILL.md` file follows Anthropic's skill specification:

```yaml
---
name: skill-name          # lowercase ASCII letters, digits, hyphens
description: "**WORKFLOW SKILL** — What the skill does. WHEN: \"trigger 1\", \"trigger 2\", \"trigger 3\". INVOKES: tools/MCP servers used. FOR SINGLE OPERATIONS: when to bypass."
---

# Skill Body (Markdown)
Instructions loaded only after skill triggers.
```

> Prefer concise positive routing by default. Test negative boundaries as near-miss
> prompts; no exclusion syntax or universal claim about model internals is required.
> Use inline double-quoted strings for this repository's distribution convention.

The inline style is a repository distribution convention; block scalars are valid
YAML. Only `name` and `description` are required by the portable standard. Prefixes,
150-character/60-word targets, `WHEN:`, and 500 tokens are Sensei heuristics, not
normative requirements. Do not pad useful descriptions. Keep `specChecks`
separate from optional `checks`; missing license/version is advisory only.
See [portability](references/portability.md) for host extensions and runtime limits.

### Skill Type Prefixes

| Prefix | When to Use |
|--------|-------------|
| `**WORKFLOW SKILL**` | Multi-step orchestration, decisions |
| `**UTILITY SKILL**` | Single-purpose helper |
| `**ANALYSIS SKILL**` | Read-only analysis/reporting |

### Token Budgets

| File | Soft Limit | Hard Limit |
|------|------------|------------|
| SKILL.md | 500 tokens | 5000 tokens |
| references/*.md | 2000 tokens | — |

### Authoring Rubric

- **Low**: Vague scope or no distinctive use cases
- **Medium**: Recognizable purpose, ambiguous routing
- **Medium-High**: Concise scope and distinctive positive use cases ← TARGET
- **High**: Medium-High + useful tool relationships and bypass guidance

These are workflow targets, not computed CLI levels.

### MCP Integration (when INVOKES present)

Review skills that invoke MCP tools using this authoring checklist (not a CLI sub-score):
- **MCP Tools Used table** - Documents tool dependencies
- **Prerequisites section** - Lists required tools
- **CLI fallback pattern** - Fallback when MCP unavailable
- **Name collision detection** - Warns when skill name matches MCP tool

See `references/mcp-integration.md` for patterns.

## When Modifying This Skill

### DO

- Keep SKILL.md focused on instructions, not documentation
- Use references/ for detailed explanations
- Run `npm run tokens -- check` after changes to verify limits
- Maintain the frontmatter format with WHEN: / USE FOR: (prefer positive routing)
- Run `npm run tokens -- score .` to check advisory compliance
- Run `npm run tokens -- analyze . --root .` to inspect repository evidence
- Add routing clarity (INVOKES/FOR SINGLE OPERATIONS) for High score
- Use skill type prefixes when appropriate

### DON'T

- Add README-style content to SKILL.md (use README.md instead)
- Exceed 1024 characters in the description field
- Remove meaningful scope boundaries without preserving them in instructions or evaluations
- Omit INVOKES when skill calls MCP tools or other skills
- Embed CLI commands without MCP option when MCP tools exist

## Testing Changes

From the repository root, run `npm ci --prefix scripts` and `npm run validate` on
Linux or Windows. Pull request CI runs the same gate on Ubuntu with Node.js 22
(`test`) and on Windows with Node.js 24 (`test-windows`).

To run individual TypeScript gates after restoring dependencies, use
`npm --prefix scripts run typecheck:tests` (test sources, no emit) and
`npm --prefix scripts run check:exports` (unused internal exports). See the
[export check guidelines](README.md#running-validation) for public entry
points and reviewed exceptions.

Run `npm run self-check` to check the Sensei skill on its own. This offline step
of `npm run validate` fails on exceeded `.token-limits.json` budgets for `SKILL.md`
or Markdown under `references/`, invalid or missing token configuration,
incomplete scans, and portable frontmatter violations. It checks that `name`
matches the distributed skill directory (`sensei`), not the worktree name.
Missing license/version and authoring heuristics such as description length
targets and routing labels are advisory only. Host-specific and behavioral
evidence do not determine portable compliance.

```bash
# Restore locked validation dependencies (first time or after lockfile changes)
npm ci --prefix scripts

# Run the full build and test gate
npm run validate

# Check all files against token limits
npm run tokens -- check

# Count tokens in specific files
npm run tokens -- count SKILL.md references/*.md

# Get optimization suggestions
npm run tokens -- suggest

# Compare with previous commit
npm run tokens -- compare HEAD~1

# Score skill against advisory checks
npm run tokens -- score .
npm run tokens -- analyze . --root .

# Run only the Vitest unit tests
cd scripts && npm test

# Replay a failing property test with the seed and path it printed
cd scripts && SENSEI_PROPERTY_SEED=<seed> SENSEI_PROPERTY_PATH=<path> npx vitest run src/properties.test.ts -t "<test name>"

# GEPA: Score a skill (no LLM calls)
uv run scripts/src/gepa/auto_evaluator.py score --skill my-skill --skills-dir skills --tests-dir tests

# GEPA: Score all skills
uv run scripts/src/gepa/auto_evaluator.py score-all --skills-dir skills --tests-dir tests

# GEPA: Test the score-only path offline (stdlib only; no GEPA install or model calls)
cd scripts/src/gepa && python -B -X utf8 -m unittest -v test_auto_evaluator.py
```

### Core/CLI import boundary

Core modules (`scripts/src/evidence.ts`, `host-profiles.ts`,
`repository-analysis.ts`, `paths.ts`, `errors.ts`, and everything under
`scripts/src/evals/`) must not import, re-export, or dynamically import anything
under `scripts/src/tokens/commands/`, directly or through other modules under
`scripts/src`. CLI commands may depend on core modules.
`npm run validate` runs `node .github/scripts/import-boundary.mjs`, which
reports each violation as `file:line:column` with the import specifier. Move a
shared helper into a core module instead of adding an exception; there are none.
When adding a core module, add it to `CORE_FILES` or `CORE_DIRS` in that script.

### Updating GitHub Actions pins

1. Select the exact upstream release tag. Run
   `gh api repos/OWNER/REPO/git/ref/tags/TAG --jq .object` to resolve it.
   If `type` is `tag`, run `gh api repos/OWNER/REPO/git/tags/SHA --jq .object`
   with that object's SHA and repeat until `type` is `commit`. Do not use
   the annotated tag object's SHA.
2. Set `uses:` to `OWNER/REPO@COMMIT_SHA # TAG` (preserve any action
   subpath). For example, `actions/checkout` release `v7.0.1` maps to
   `3d3c42e5aac5ba805825da76410c181273ba90b1`. Record the upstream release
   and full commit in the PR. Leave `./` references alone; pin `docker://`
   images by their `@sha256:` digest.
3. Run `npm run validate` after restoring the locked validation dependencies.
   The pin check reads workflow and composite action YAML locally; it does
   not fetch or execute any referenced actions.

## Token CLI Reference

```bash
npm run tokens -- count [paths...]     # Count tokens in markdown files
npm run tokens -- check [paths...]     # Check files against token limits
npm run tokens -- suggest [paths...]   # Get optimization suggestions
npm run tokens -- compare [refs...]    # Compare tokens between git refs
npm run tokens -- score [skillDir]    # Advisory checks
npm run tokens -- analyze [skillDir]  # Resource, script, trust, and lifecycle evidence

# Options
--format=json       # Output as JSON instead of table
--strict            # Exit with error if limits exceeded (check only)
--sort=tokens       # Sort by token count (count only)
--min-tokens=100    # Filter files below threshold (count only)
```

## Common Tasks

### Adding a New Reference File

1. Create `references/new-topic.md`
2. Run `npm run tokens -- check references/new-topic.md` to verify limits
3. Add link in SKILL.md under "Reference Documentation" section

### Updating Token Limits

Edit `.token-limits.json`:
```json
{
  "defaults": {
    "SKILL.md": 5000,
    "references/*.md": 2000,
    "*.md": 4000
  },
  "overrides": {
    "README.md": 4000
  }
}
```

### Adding Test Framework Support

1. Create template in `references/test-templates/{framework}.md`
2. Document usage in `references/configuration.md`

## Commit Message Format

```
type: description

Examples:
- feat: add support for vitest test framework
- fix: handle multi-line descriptions in scorer
- docs: clarify token budget in scoring.md
```

## Dependencies

- Node.js 22.x (22.12.0+), 24.x, or 26.0.0+ (for the current source CLI and contributor toolchain)
- npm (for running scripts)
- Python 3.10+ for the optional GEPA auto-evaluator's score-only commands
- The optional optimizer is locked and tested on Python 3.10–3.12; see [GEPA setup](references/configuration.md#optional-gepa-optimization).
- No runtime dependencies for the skill itself
