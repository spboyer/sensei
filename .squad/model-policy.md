# Sensei role and model policy

Approved by Shayne Boyer; effective 2026-12-09. This supersedes older model assignments and site-only routing, not unrelated repository gates. Role-fit judgments below are practical choices, not benchmark-best claims.

## Author defaults

| Identity | Role | Selector | Role-fit rationale |
|----------|------|----------|--------------------|
| Squad | Coordinator | `hydrafusion` | Intended host routing; see the observed limitation below |
| Rusty | Lead / Architecture | `claude-opus-5.5` | Architecture synthesis, trade-offs, blocker clearing |
| Linus | Site / Frontend | `claude-sonnet-5.5` | Astro implementation, accessible UI and layout refinement |
| Basher | Docs / Skill Authoring / Content | `claude-sonnet-5.5` | Concise skill instructions, editorial judgment and examples |
| Livingston | Evidence and Test Engineer | `mai-code-2` | Adversarial contract tests and evidence verification |
| Danny | Core Engine Engineer | `gpt-6.2-sol` | TypeScript scoring/parsing/evidence/analysis/tokens and Python GEPA |
| Virgil | Release / DevOps | `gpt-6.1-terra` | npm consumers, Action/CI boundaries, packaging and operational telemetry when applicable |
| Scribe / Ralph | Bounded logger / monitor | `mai-code-2-flash` | Narrow support tasks, not autonomous domain ownership |
| Rai / Fact Checker | On-demand support | `mai-code-2` | Focused responsible-AI checks / claim verification |

`config.json` uses only supported `version: 1`, `stateBackend: "local"`, `defaultModel`, and lowercase `agentModelOverrides`. No synthetic reviewer keys: conditional review selection lives here and is applied at dispatch.

## Current runtime limitation

The current host rejected an actual Squad spawn using `hydrafusion`. The coordinator explicitly authorized retrying **Squad only** with `model` omitted, inheriting host routing. Keep the configured intent, disclose this execution fallback, and do not claim a concrete Fusion model, successful selector enforcement, or a verified underlying Fusion family.

All other author and reviewer selectors remain checked at dispatch. An unsupported selector requires disclosure and explicit authorization for a different route, not silent substitution. Configuration is intent, not evidence that the host used it.

## Migration caveat (2026-12-09)

The original `.ai-team/casting/history.json` used `agent_map`. Original casting files are archived verbatim in `.squad/casting/legacy-v0.4.1/`; the parent renamed the input field to `agents` before supported pinned Squad 2.0.0 `upgrade --force` generated the transactional pair. The resulting snapshot stores agent IDs in `agents`, with names retained in the registry. Archive bytes, original IDs/names/dates/universe, and current pair transaction/revision/SHA256 checks were verified locally. Supported CLI cast then added Danny and Virgil with `cli-cast` provenance; it did not recast the original four.

The parent reports a successful pinned state MCP handshake/health check; the Windows `squad doctor` quoted-`npx` probe error is not evidence of bridge failure. The parent also reports custom workflows preserved except path replacements, unintended extra release/promote workflows and old installer root template duplicates removed. These are migration provenance, not claims that model selectors were enforced.

Validation remains qualified: the parent reports build and first contracts suite passed, five pre-existing Windows tests failed (`npm.cmd` spawning / absolute `--import` URL), and the package test failed on pre-existing Windows tar carriage-return/directory-entry differences. No unrelated Windows fixes are included. A host-opaque author still leaves the actual-author selector-difference guarantee unmet. The dated [one-time migration exception](decisions.md#2026-12-09-one-time-squad-2x-migration-pr-exception-non-precedent), authorized by the coordinator under Shayne's merge instruction, applies to THIS migration PR ONLY: explicit `mai-code-2` real Squad independent review must pass, all required CI must be green on the current head, and the PR must have no conflicts and not be draft. It supersedes the earlier two-review proposal; no second GPT review is currently required. It does not claim enforcement, waive CI, or weaken the strict future per-task rule below.

## Independent review: every artifact

Apply this matrix to code, tests, docs, configuration, policy, and cross-role artifacts alike. Classify by the **actual author model**, never the charter default, role, or filename.

| Actual author model | Required reviewer selected model |
|---------------------|----------------------------------|
| Known non-MAI model | `mai-code-2` |
| Any MAI-family model (including `mai-code-2-flash`) | `gpt-6.2-sol` |
| Unknown / unresolved inherited routing | Report unmet guarantee; resolve actual authorship before claiming compliance |

- Choose a **distinct non-author identity**, qualified for the artifact, **and** a reviewer selected model different from the actual author model.
- Rusty may review others' work using the required review selector, not necessarily his author default. Rusty's artifacts require Livingston or another qualified specialist.
- Livingston's MAI-authored tests require a different identity on `gpt-6.2-sol`; test authorship is not an independence exemption.
- For mixed-author artifacts, record every contributor's actual model and require independence from all authors. If no single matrix selection satisfies this, separate reviewable artifacts or report the guarantee unmet; do not silently waive it.
- Distinct observable selectors demonstrate selector-level independence only. They do not prove distinct underlying model families for Fusion or other opaque routing.
- Rubber-duck consultation uses `mai-code-2-flash`, except when the actual author model is exactly `mai-code-2-flash`, then use `gpt-6.2-sol`. It is bounded advice, not a substitute for artifact review.
- An unknown author model or inability to enforce a required selector leaves the guarantee **unmet**. Report the limitation and request a supported route; do not mark the gate satisfied.

## Rejection and evidence

On rejection, the author is locked out of the immediate revision, including advising or pairing on that artifact. Assign a different qualified revision author. The reviewer must not author the immediate revision and then approve it; select a distinct non-author reviewer under the matrix for the revision's actual author model. Escalate exhausted eligible identities to the user rather than recycling a locked-out author.

Record per artifact: accountable owner, all author identities and actual model IDs (or `unknown`), requested selectors, observed dispatch results, authorized fallbacks, reviewer identity/selected model, verdict, and any unmet guarantee. Do not infer the actual author model from a configured preference or from this session's inherited routing. Review supplements, never replaces, repository validation and merge requirements.

## Why the roster extends beyond the site

The following user-supplied recent issue context motivates ownership and evidence needs; it is not a new verification claim or a benchmark:

- #93 incomplete token reads, #94 Windows validation, #95 token/spec gates, #97 parity corpus, #98 property tests, #99 GEPA tests, #100 test typechecking: Danny owns engine changes; Livingston verifies contracts and failure paths.
- #96 npm packed consumer, #104 Action pins, #105 GEPA dependency lock: Virgil owns distribution and release boundaries, coordinating narrowly with Danny for engine dependencies.
- #101 CLI-core boundary and #103 trace-backed activation: Rusty guides contracts; Danny owns implementation, Livingston verifies evidence without upgrading unknown results into success.
- Merged #70 evidence ladder, #73 GitHub distribution, #77 authoring calibration, #80/#81 routing verbs, #82 Git stderr, #63/#64 canonical validation motivate distinct engine, release, authoring, and QA responsibilities.

See [team.md](team.md) for the six-member roster and separate support identities, and [routing.md](routing.md) for area-label ownership. No speculative fan-out or adjacent implementation is authorized by this policy.
