# Changelog

## Unreleased

No unreleased changes.

## 1.8.1 - 2026-12-30

### Fixed

- `check --expect` rejects an inventory that is not valid UTF-8. Malformed
  bytes were replaced with U+FFFD and could report complete coverage; the check
  now exits 1 with an error naming the inventory on stderr and no stdout,
  even with `--format=json`. A leading BOM is stripped, and a literal U+FFFD in
  a valid inventory still matches
  ([#161](https://github.com/spboyer/sensei/issues/161),
  [#162](https://github.com/spboyer/sensei/pull/162)).
- Timing-dependent behavioral evaluation tests no longer fail intermittently on
  Windows. This change is test-only and does not affect the CLI
  ([#156](https://github.com/spboyer/sensei/issues/156),
  [#163](https://github.com/spboyer/sensei/pull/163)).

## 1.8.0 - 2026-12-24

### Added

- `check --expect <file>` compares the scan against a checked-in Markdown
  inventory maintained independently of discovery. Missing expected files fail
  the check and appear in the table summary and JSON `missingFiles`; JSON also
  reports the unique `expectedFiles` count. The GitHub Action accepts the same
  inventory through its optional `expect` input
  ([#150](https://github.com/spboyer/sensei/issues/150),
  [#157](https://github.com/spboyer/sensei/pull/157)).

## 1.7.2 - 2026-12-24

### Fixed

- Token counts and the character counts reported by `count` and `compare` now
  match for LF, CRLF, and CR line endings, so budgets give the same result on
  Windows and Linux. Windows users may see slightly lower counts
  ([#149](https://github.com/spboyer/sensei/issues/149),
  [#154](https://github.com/spboyer/sensei/pull/154)).

## 1.7.1 - 2026-12-22

### Fixes

- `count` and `suggest` now report incomplete scans and exit with status `1`
  when discovery or file reads fail. JSON output retains the available results
  and adds `complete`, `discoveredFiles`, `failedFiles`, and `errors`
  ([#146](https://github.com/spboyer/sensei/pull/146)).
- Negative clauses such as `DO NOT USE FOR:` no longer count as positive
  trigger formats in advisory scoring
  ([#147](https://github.com/spboyer/sensei/pull/147)).

## 1.7.0 - 2026-12-21

### Installation

- Install Sensei's skill from its repository-hosted Copilot CLI marketplace.
  Install the CLI engine separately from GitHub Releases
  ([#130](https://github.com/spboyer/sensei/pull/130)).

### Fixes

- Flag incomplete token-limit scans in table output and report discovered and
  unreadable file counts in JSON without inflating them for directory errors
  ([#135](https://github.com/spboyer/sensei/pull/135)).
- Parse GEPA trigger arrays without treating brackets inside quoted or
  commented text as array delimiters
  ([#140](https://github.com/spboyer/sensei/pull/140)).
- Check unquoted asset attributes when verifying the built docs site's files
  and `/sensei/` base path ([#121](https://github.com/spboyer/sensei/pull/121)).

### Validation and supply chain

- Run full validation on Windows with Node.js 24 alongside Ubuntu with Node.js 22
  ([#133](https://github.com/spboyer/sensei/pull/133)).
- Pin external GitHub Actions to full commits and enforce the pins in validation
  ([#134](https://github.com/spboyer/sensei/pull/134)).
- Hash-lock optional GEPA dependencies and verify installation on Linux and
  Windows with Python 3.10 through 3.12
  ([#136](https://github.com/spboyer/sensei/pull/136)).
- Verify GEPA's score-only path offline without installing the optimizer
  ([#138](https://github.com/spboyer/sensei/pull/138)).
- Reject unused local declarations and parameters in the TypeScript build
  ([#132](https://github.com/spboyer/sensei/pull/132)).
- Type-check test sources without emitting production artifacts
  ([#137](https://github.com/spboyer/sensei/pull/137)).
- Detect unused internal TypeScript exports without requiring callers for public
  entry points ([#139](https://github.com/spboyer/sensei/pull/139)).
- Add seeded, replayable property tests for evidence aggregation, quoted
  frontmatter, and path containment
  ([#141](https://github.com/spboyer/sensei/pull/141)).
- Prevent core modules from depending on CLI command code
  ([#142](https://github.com/spboyer/sensei/pull/142)).
- Gate changes on Sensei's own portable frontmatter and configured token budgets
  ([#143](https://github.com/spboyer/sensei/pull/143)).
- Expand the offline parity corpus pinned to the upstream Agent Skills validator
  ([#131](https://github.com/spboyer/sensei/pull/131)).

### Contributor workflow

- Move issue routing to the Sensei Project and maintainers
  ([#124](https://github.com/spboyer/sensei/pull/124)).
- Remove retired Squad issue, label, and branch-guard workflows
  ([#125](https://github.com/spboyer/sensei/pull/125)).
- Remove the retired Squad agents, templates, and repository scaffolding
  ([#126](https://github.com/spboyer/sensei/pull/126)).

## 1.6.4 - 2026-12-14

### Fixes

- Reject invalid explicit and auto-discovered token-limit configs while
  supporting defaults-only configs. Discovery and read failures add `complete`
  and `errors` JSON fields and exit nonzero even without `--strict` (#114;
  closes #84, #86, #93).
- Recognize `summarize`, `summarise`, and `review` as action leads (#117;
  closes #76).
- Stop counting `DO NOT USE FOR:` as a positive `USE FOR:` trigger in the GEPA
  score-only evaluator (#113; closes #87).

### Documentation

- Lead with GitHub and Git installation paths in the README and docs site,
  including pinned `v1.6.3` installs and source CLI instructions (#111).

### Release and packaging

- Validate and publish only the selected tag's exact commit using pinned Node
  22.14.0 and npm 11.5.1 (#116; closes #91).
- Test the packed npm tarball in an isolated offline consumer, exercising the
  installed `sensei` launcher and a damaged-launcher negative case (#118;
  #96).

### Contributor tooling and governance

- Establish `npm run validate` as the canonical gate and wire it into Squad CI,
  preview validation, and release workflows (#63, #64).
- Suppress expected Git stderr in packaging tests while retaining diagnostics
  for actual errors (#82).
- Build preview docs with the maintained Astro site and verify generated script,
  stylesheet, and modulepreload URLs use the `/sensei/` base and exist in the
  artifact (#110; #90).
- Upgrade Squad to 2.0, rebalance roles, and require independent reviews using
  the model policy (#106).

## 1.6.3 - 2026-11-13

### Workflow completion and role leads

- Recognizes explicit `Handoff Rules` and `Self-Deactivate` headings as workflow
  completion contracts.
- Recognizes bounded terminal handoffs, fully wired/initialized outcomes, and
  explicit `<skill> is done` statements without accepting incidental mentions.
- Accepts a short domain/role label when the immediately following sentence is
  action-led, while keeping long preambles and noun-only descriptions advisory.
- Adds isolated regressions from `aspire-init`, `aspireify`, and the Aspire router.

## 1.6.2 - 2026-11-13

### Calibrated authoring evidence

- Recognizes explicit validate, verify, report, idempotence, and failure
  contracts as workflow completion evidence.
- Treats description length, negative boundaries, reference-module count,
  constraint count, and sub-5000-token complexity as observations rather than
  universal warnings.
- Restricts over-specificity warnings to unmasked absolute paths and private IP
  literals, with exact evidence in the finding.
- Recognizes common domain action verbs, simple inflections, leading adverbs,
  and first-run workflow language.
- Adds regression coverage from the released `microsoft/aspire-skills` audit.

## 1.6.1 - 2026-11-13

### GitHub-first distribution

- The composite Action now runs the source from its pinned GitHub Action ref
  instead of downloading `@spboyer/sensei` from npm.
- GitHub Releases attach an installable compiled package tarball, source bundle,
  source provenance, and SHA-256 checksum manifests.
- `package-version` remains as a deprecated Action input; the Action ref is now
  the version selector.
- npm remains an optional distribution channel until its trusted-publisher
  binding is configured.

## 1.6.0 - 2026-11-13

### Skill quality evidence ladder

- Added six independent profiles for portable specification, host
  compatibility, information architecture, behavioral evidence, safety/supply
  chain, and lifecycle health.
- Added normalized findings with explicit basis, state, severity, evidence
  level, remediation, limitations, and per-profile summaries while preserving
  the legacy `specChecks` and `checks` arrays.
- Added portable and Copilot frontmatter profiles plus a commit-pinned Agent
  Skills validator corpus.

### Repository analysis

- Added `sensei analyze` and the `@spboyer/sensei/analyze` export.
- Added contained Markdown, reference-style, and Copilot `#file:` resource
  analysis with realpath and symlink protection.
- Added aggregate MCP resource limits, script readiness and capability signals,
  dependency-lock checks, and lifecycle evidence.
- Added adversarial coverage for code samples, dangling and escaping symlinks,
  linked scripts, oversized manifests, and false-positive test detection.

### Behavioral evaluation

- Added positive, near-miss, sibling-collision, and held-out case metadata.
- Added precision, recall, false-positive rate, routing variance, and holdout
  summaries.
- Added negative-text, regular expression, bounded JSON shape, artifact,
  trajectory, and trusted command assertions.
- Added shared execution deadlines and explicit positive baseline-lift gates for
  improvement claims.
- Documented Copilot/Vally and Promptfoo adapter mappings without adding either
  framework as a core dependency.

### Aspire pilot and documentation

- Validated the analyzer against all eight `microsoft/aspire-skills` skills,
  recorded false-positive corrections, and kept unproven prose heuristics
  advisory.
- Updated the root README, skill workflow, configuration and evaluation
  references, composite Action, and website for the evidence model.
- Prepared npm trusted publishing with GitHub OIDC; npm remains optional until
  the package publisher binding is enabled.

### Portable validation and evidence

- **YAML validation** ([#31](https://github.com/spboyer/sensei/pull/31)). Maintained YAML parser, duplicate/type/alias diagnostics, and separate portable `specChecks` versus optional `checks`. License/version remain advisory; routing labels and token targets are Sensei conventions.
- **Behavioral evaluation** ([#30](https://github.com/spboyer/sensei/pull/30)). Opt-in `eval` with trusted adapters, repeated positive/near-miss cases, baselines, literal output assertions, and explicit unavailable evidence. See [evaluation](references/evaluation.md); synthetic fixtures do not measure live host performance.
- **Source bundles** ([#32](https://github.com/spboyer/sensei/pull/32)). Commit-pinned `sensei.tar.gz`, provenance, and checksums; 30-day Actions retention. Source only, separate from npm and downstream dotfiles updates. See [distribution](references/distribution.md).
- **Squad maintenance** ([#24](https://github.com/spboyer/sensei/pull/24)). Refreshed role preferences inherit host defaults. The protected-branch guard allows reviewed team/decision/charter files while blocking runtime state; historical decisions remain preserved.

### Repo-local policy and proof

Merged in [#23](https://github.com/spboyer/sensei/pull/23) for [#22](https://github.com/spboyer/sensei/issues/22):

- **Respect repo-local frontmatter policy.** `sensei score` detects `.sensei.json` (or `AGENTS.md` short-description cues) and reports the target's style in output/proof artifacts. This originally waived a description-length floor; the current scorer has no 150-character minimum. Pass `--no-repo-policy` to opt out of detection.
- **Verify tooling before claiming missing.** SKILL.md guardrail directs Sensei to confirm files exist on disk (`ls` / `git ls-files`) before suggesting they be created, eliminating false "missing tooling" recommendations.
- **Emit proof artifact.** New `--emit-proof[=path]` flag writes `sensei-audit.md` summarizing the score result and detected repo policy — gives PR review bots and humans a concrete artifact to link from PR bodies.
- **GEPA opt-in.** `auto_evaluator.py score` / `score-all` accept `--respect-repo-policy` for users running optimization against external repos with short-description policies.
- **Composite action.** Optional `emit-proof` input on the current source action. The action invokes npm (`package-version: latest` by default), not its checkout's CLI; both the Action ref and package version must support the requested flag. Existing workflows are unchanged without it.
