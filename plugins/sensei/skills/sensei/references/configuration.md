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

Each skill has a `SKILL.md` and optional resource directories. Keep trigger
tests by skill:

```
skills/my-skill/SKILL.md
skills/my-skill/references/
tests/my-skill/triggers.test.ts  # or test_triggers.py
tests/my-skill/prompts.md
```

## Discovery and Overrides

Sensei looks for `skills/` or `.github/skills/`. Specify other locations in the
prompt, for example: `Run sensei on all skills with skills in packages/ai/skills/
and tests in packages/ai/tests/`. For GitHub Actions skills, use `.github/skills/`
and `.github/tests/`.

Sensei looks for Jest/Vitest in `package.json`, pytest in `pytest.ini` or
`pyproject.toml`, and Go tests via `go.mod`; otherwise it uses `prompts.md`
for manual review.

## Token Limits

| Setting | Default | Override Example |
|---------|---------|------------------|
| Workflow soft target | 500 | Specify a target in the workflow prompt |
| Configured check limit | `.token-limits.json` | `--config=path/to/limits.json` |

The 500-token target is advisory; the spec recommends under 5000. A limits file
can define just `defaults`:

```json
{"defaults":{"SKILL.md":500,"*.md":2000}}
```

`overrides` defaults to an empty map; limits must be finite, non-negative
numbers. `check` and `suggest` use `--config` (relative to `--root`) or discover
`.token-limits.json` at the root. Only an absent discovered config uses built-in
limits. Missing explicit, unreadable, or invalid config fails before scanning
with a stderr diagnostic and no JSON report.

`check` exits 1 for discovery/read failures, or limit breaches with `--strict`.
Unless `--quiet`, incomplete table output ends with
`1/2 files within limits — scan incomplete (1 unreadable)`, even if none are
readable. Discovery failures do not inflate the denominator.

`check --format=json` includes `complete`, `results`, and `errors` (`stage`,
absolute `path`, and `message`). `totalFiles` counts readable results;
`discoveredFiles` adds unique read failures (`failedFiles`), not discovery
errors. Complete scans have `errors: []`. Diagnostics go to stderr, even with
`--quiet`. See [scoring](scoring.md).

`count` and `suggest` likewise exit 1 on discovery/read errors, report them on
stderr, and preserve readable results. Their JSON adds `complete`,
`discoveredFiles`, `failedFiles`, and `errors`.
`discoveredFiles` counts readable files plus unique read failures; discovery
errors do not affect counts. Incomplete table/text output ends with
`scan incomplete (N unreadable)` and omits success summaries. Missing selected
paths still fail rather than producing an incomplete report.

Set workflow overrides in the prompt, e.g. `target High adherence`, `max 3
iterations`, or `token target 800`. Use `--fast` for a manual `prompts.md` review
without executing tests.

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

`sensei score --emit-proof` writes `sensei-audit.md` beside the skill with
profile findings, frontmatter, token/module counts, and spec and advisory checks.
Set a destination with `--emit-proof=path/to/file.md` or the Action's `emit-proof` input.

Pin the composite Action ref to run its CLI source with locked dependencies.
The deprecated `package-version` input instead runs that npm version.
See [release status](https://github.com/spboyer/sensei/blob/main/README.md#distribution-and-release-status).

## Optional behavioral evaluation

From the target workspace with the separately installed `sensei` CLI on PATH:

```bash
sensei eval manifest.json --root=/path/to/project --format=json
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
