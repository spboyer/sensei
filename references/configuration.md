# Configuration

Project setup patterns for using Sensei.

## Workflow invocation

These are requests to the skill, not token CLI flags:

```text
Run sensei on my-skill
Run sensei on skill-a, skill-b
Run sensei on all Low-adherence skills
Run sensei on all skills
Run sensei on my-skill --fast
Run sensei on my-skill --gepa
```

Default target is Medium-High (advisory), with at most five iterations per skill.
`--fast` skips tests and reports them as not run. `--gepa` replaces template
editing with optional proxy-based optimization; it does not observe activation.
For help, explain modes and show the token CLI commands below. Process batches
sequentially and ask before commits or discarding changes.

## CLI evidence commands

```bash
sensei score skills/my-skill --root . --profile=portable
sensei score skills/my-skill --root . --profile=copilot --emit-proof
sensei analyze skills/my-skill --root . --format=json
```

`score` preserves the legacy `specChecks` and `checks` arrays while adding
normalized `findings` and per-profile summaries. `analyze` builds a contained
resource graph and reports information-architecture, script, safety, and
lifecycle evidence. The available score profiles are `portable` and `copilot`.

## Directory Structure

Sensei expects skills in a standard structure:

```
project/
├── skills/                    # or .github/skills/
│   ├── skill-one/
│   │   ├── SKILL.md
│   │   └── references/
│   └── skill-two/
│       ├── SKILL.md
│       └── scripts/
└── tests/
    ├── skill-one/
    │   ├── triggers.test.ts   # or test_triggers.py
    │   └── prompts.md
    └── skill-two/
        └── prompts.md
```

## Auto-Detection

Sensei auto-detects the skills directory by checking:

1. `skills/` in project root
2. `.github/skills/`
3. Custom path specified in prompt

## Custom Paths

Override defaults in your prompt:

```
Run sensei on my-skill with skills in src/ai/skills/ and tests in spec/
```

Or be explicit:

```
Run sensei on my-skill
- Skills directory: custom/skills/
- Tests directory: custom/tests/
- Token limit: 800
```

## Test Framework Detection

Sensei detects test frameworks by checking:

1. `package.json` → Jest/Vitest (JavaScript/TypeScript)
2. `pytest.ini` or `pyproject.toml` → pytest (Python)
3. `go.mod` → Go testing
4. Fallback → Generic prompts.md

## Token Limits

| Setting | Default | Override Example |
|---------|---------|------------------|
| Workflow soft target | 500 | Specify a target in the workflow prompt |
| Configured check limit | `.token-limits.json` | `--config=path/to/limits.json` |

The 500-token target is advisory; the spec recommends under 5000 tokens, not a
mandatory hard limit. A limits file can define just `defaults`:

```json
{"defaults":{"SKILL.md":500,"*.md":2000}}
```

`overrides` is optional and defaults to an empty map. Limits must be finite,
non-negative numbers. `check` and `suggest` use `--config` if supplied (relative
paths resolve from `--root`), otherwise they look for `.token-limits.json` at
the root. Only an absent auto-discovered config uses built-in limits. A missing
explicit config or any unreadable or invalid config fails before scanning, with
a diagnostic on stderr and no JSON report.

Exceeding a limit makes `check` fail only with `--strict`. Discovery and file
read failures always exit 1. Unless `--quiet` is set, an incomplete scan ends
its table output with a summary such as `1/2 files within limits — scan
incomplete (1 unreadable)`, even when no files could be read. Files that could
not be enumerated because of a discovery error do not inflate the denominator.

`check --format=json` writes one report to stdout for an accepted scan,
including `complete` and an `errors` array with `stage` (`discovery` or `read`),
absolute `path`, and `message` for each failure. `totalFiles` still counts only
successfully measured results. The additive `discoveredFiles` field counts
those results plus `failedFiles`, the number of unique file paths that failed
during reads. Discovery errors appear in `errors` but do not add to either
count. A complete scan has `errors: []`, even if it is empty or exceeds a
limit. Scan diagnostics go to stderr, including with `--quiet`. See
[scoring](scoring.md).

## Scoring Target

| Setting | Default | Override Example |
|---------|---------|------------------|
| Target score | Medium-High | "target High adherence" |

## Iteration Limits

| Setting | Default | Override Example |
|---------|---------|------------------|
| Max iterations | 5 | "max 3 iterations" |

## Example Configurations

### Monorepo

```
Run sensei on all skills
- Skills: packages/ai/skills/
- Tests: packages/ai/tests/
```

### GitHub Actions Skills

```
Run sensei on my-action
- Skills: .github/skills/
- Tests: .github/tests/
```

### No Tests

```
Run sensei on my-skill --fast
```
(Creates prompts.md for manual review)

## Repo-local Policy

If the target repo prefers short trigger-phrase descriptions, drop a `.sensei.json` at its root:

```json
{ "descriptionStyle": "short-trigger" }
```

Or express the same preference with the supported policy override:

```json
{ "advisoryOverrides": { "minDescriptionLength": false } }
```

`sensei score` reports this policy (and short-description cues in `AGENTS.md`)
in CLI output and proof artifacts. The current portable scorer has no
150-character minimum; the authoring loop should preserve useful short descriptions.
Disable policy detection with `--no-repo-policy`.

## Proof Artifact

`sensei score --emit-proof` writes `sensei-audit.md` next to the skill,
summarizing profile states, normalized findings, frontmatter, token/module
counts, spec checks, and advisory checks. PR review bots and humans can link it
from PR bodies. Override the path with `--emit-proof=path/to/file.md`. In the
GitHub Action, set the `emit-proof` input to a path.

The composite Action installs locked dependencies and runs the CLI source from
its own pinned Action checkout. Pin the Action ref for reproducible behavior.
The legacy `package-version` input is deprecated. When explicitly supplied, it
still runs that npm version for compatibility; omit it to run the pinned Action
checkout. See [release status](../README.md#distribution-and-release-status).

## Optional behavioral evaluation

From a current checkout with script dependencies installed:

```bash
npm run --silent tokens -- eval manifest.json --root=/path/to/project --format=json
```

Supply a trusted host adapter, repeated positive, near-miss, sibling-collision,
and optional held-out cases, rich assertions, and a without-skill or
prior-version baseline. Missing activation evidence cannot pass. Improvement
claims require a positive lift threshold. Adapters run local code with inherited
credentials and own trace authenticity and session isolation. See the
[manifest, protocol, and smoke test](evaluation.md) and
[adapter mappings](adapters.md). GEPA fitness is separate.

## Optional GEPA optimization

GEPA uses keyword/proxy fitness rather than observed host activation. From the
Sensei checkout, with Python and uv available:

```bash
uv run scripts/src/gepa/auto_evaluator.py score --skill my-skill --skills-dir skills --tests-dir tests
```

Score-only mode uses the standard library and does not make LLM calls.
To optimize, create a fresh environment with Python 3.10, 3.11, or 3.12.
Linux and Windows are tested. Install only the pinned wheels whose hashes
match the committed lock:

```bash
uv venv --python 3.12 .venv-gepa
uv pip install --python .venv-gepa --only-binary=:all: --require-hashes -r scripts/src/gepa/requirements.txt
.venv-gepa/bin/python scripts/src/gepa/auto_evaluator.py optimize --skill my-skill --skills-dir skills --tests-dir tests
```

On Windows, run `.\.venv-gepa\Scripts\python.exe` instead of `.venv-gepa/bin/python`.
Optimization requires model access. If the configured index cannot supply a
matching wheel, installation fails rather than falling back to an unlocked dependency.

To update the lock intentionally, edit `scripts/src/gepa/requirements.in` as
needed, then run the following from the checkout root with uv 0.13.9 and review
both files. `--upgrade` refreshes all compatible transitive pins; omit it to
retain existing pins where possible, as CI does when checking for drift.

```bash
uv --no-config pip compile --default-index https://pypi.org/simple --python-version 3.10 --universal --generate-hashes --no-header --upgrade --output-file scripts/src/gepa/requirements.txt scripts/src/gepa/requirements.in
```

Use explicit paths: the token CLI does not implement `SENSEI_*` environment
variables or `--token-limit`.

## Integration with CI

Run Sensei in CI to validate skill compliance:

```yaml
# .github/workflows/skill-lint.yml
- name: Check skill compliance
  run: |
    sensei check --root . --config .token-limits.json --strict
```

This enforces configured token limits, not an advisory score threshold.
Use `sensei score skills/my-skill --format=json` for separate
portable-spec diagnostics and optional recommendations.
Use `sensei analyze skills/my-skill --root . --format=json` for
contained repository evidence.
