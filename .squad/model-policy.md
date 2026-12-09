# Sensei role and model policy

Approved by Shayne Boyer; effective 2026-12-09. This policy supersedes older model assignments and the site-only roster. It does not relax unrelated repository validation or merge gates. Role-fit rationales are practical judgments, not benchmark claims.

## Author defaults

Selectors below are host-advertised recommendations. Confirm each one is available when dispatching. If the host rejects one, report it and get explicit authorization for a different route. Never substitute silently.

| Identity | Role | Selector | Why this fit |
|----------|------|----------|--------------|
| Squad | Coordinator (routing only) | `hydrafusion` | Configured intent. See [Coordinator routing limitation](#coordinator-routing-limitation) |
| Rusty | Lead / Architecture | `claude-opus-5.5` | Architecture trade-offs, cross-cutting contracts, blocker clearing |
| Linus | Site / Frontend | `claude-sonnet-5.5` | Astro implementation and accessible layout refinement |
| Basher | Docs / Skill Authoring / Content | `claude-sonnet-5.5` | Concise skill instructions, editorial judgment, examples |
| Livingston | Evidence and Test Engineer | `mai-code-2` | Adversarial contract tests and evidence verification |
| Danny | Core Engine Engineer | `gpt-6.2-sol` | TypeScript scoring/parsing/evidence/analysis/tokens and Python GEPA |
| Virgil | Release / DevOps | `gpt-6.1-terra` | npm consumers, Action/CI boundaries, packaging, telemetry when applicable |
| Scribe, Ralph | Bounded support | `mai-code-2-flash` | Narrow logging and monitoring; no domain ownership |
| Rai, Fact Checker | On-demand support | `mai-code-2` | Focused responsible-AI checks and claim verification |

`config.json` records these defaults using only supported Squad 2 keys: `version: 1`, `stateBackend: "local"`, `defaultModel`, and lowercase `agentModelOverrides`. It has no reviewer keys. Conditional reviewer selection is defined below and applied at dispatch. Configuration records intent; it is not evidence of which model ran.

## Coordinator routing limitation

`defaultModel: "hydrafusion"` is the configured coordinator intent, but this host rejected `hydrafusion` on an actual Squad spawn. The coordinator authorized omitting `model` for **Squad coordination only**, which inherits host routing. Under that route:

- No concrete Fusion model, underlying Fusion family, or successful selector enforcement may be claimed.
- Squad must not author reviewable artifacts. Anything produced under inherited routing has an unknown author model, so its review guarantee is unmet until it is re-authored on an explicit selector.
- The route does not extend to specialists, support identities, or reviewers. Their selectors are checked at every dispatch.

There is no migration or one-time exception to this policy.

## Independent review: every artifact

This applies to code, tests, docs, configuration, policy, and cross-role contributions. Select the reviewer by the **actual author model**. Do not use the charter default, role, or file type.

| Actual author model | Reviewer selected model |
|---------------------|-------------------------|
| Known non-MAI model | `mai-code-2` |
| Any MAI-family model, including `mai-code-2-flash` | `gpt-6.2-sol` |
| Unknown, including inherited routing | None qualifies. Report the guarantee unmet and resolve authorship first |

Requirements:

1. The reviewer is a **distinct, qualified, non-author identity**. The reviewer's selected model also differs from the actual author model.
2. A reviewer runs on the matrix selector, not their own author default. Rusty may review other specialists' work. Rusty's own artifacts need Livingston or another qualified specialist.
3. Livingston's tests are MAI-authored, so they need a different identity on `gpt-6.2-sol`. Authoring tests does not exempt an artifact from review.
4. Mixed-author artifacts record every contributor's actual model. The reviewer must be independent of all of them. If no single selection satisfies that, split the artifact or report the guarantee unmet.
5. Rubber-duck consultation uses `mai-code-2-flash`. If the actual author model is exactly `mai-code-2-flash`, use `gpt-6.2-sol` instead. A rubber duck advises only; it never replaces artifact review.
6. Distinct selectors prove selector-level independence only. They do not prove distinct underlying families for Fusion or other opaque routing.
7. If the actual author model is unknown or a required selector cannot be enforced, the gate is **unmet**. Report it and request a supported route; never mark it satisfied.

## Rejection lockout and evidence

When a reviewer rejects an artifact, its author is locked out of the immediate revision, including advising or pairing on it. A different qualified identity revises. The rejecting reviewer may not author that revision and then approve it. Review each revision under the matrix for the revision author's actual model. If every eligible identity is locked out, escalate to the user.

For each artifact, record:

- the accountable owner;
- every author identity with its requested selector and actual model ID, or `unknown`;
- dispatch results and any user-authorized fallback;
- the reviewer identity, selected model, and verdict;
- any unmet guarantee.

Never infer the actual author model from configuration or from an inherited session. Review adds to repository validation and merge requirements; it never replaces them.

## Provenance of this policy (2026-12-09)

**Mechanical migration (parent coordinator).** Supported Squad 2.0.0 CLI migration steps were run by the parent coordinator. The original `.ai-team/casting/` files are archived verbatim in `.squad/casting/legacy-v0.4.1/`. The legacy `agent_map` field was renamed to `agents` before the pinned `upgrade --force` produced the transactional registry/history pair. The parent reports local verification of archive bytes, original IDs/names/dates/universe, and the pair's transaction/revision/SHA256. The supported CLI cast then added Danny and Virgil with `cli-cast` provenance and did not recast the original four. Workflow restoration and similar mechanical steps are parent-reported and are not covered by this authorship record. Parent-reported validation limits (pre-existing Windows `npm.cmd`/`--import` and tar differences) still stand, and no unrelated Windows fixes are included.

**Team-policy authorship.** Rusty re-authored the team-policy files listed below on explicit `claude-opus-5.5`. That is the selector requested and reported by the runtime for this authoring dispatch. The earlier host-opaque authorship of these files is superseded, and the one-time migration review exception was revoked before merge. Files: `.squad/team.md`, `.squad/routing.md`, `.squad/model-policy.md`, `.squad/config.json`, the 2026-12-09 entry in `.squad/decisions.md`, charters for Rusty, Linus, Basher, Livingston, Danny, Virgil, Scribe, and Ralph, the Sensei hooks in `.github/agents/squad.agent.md` and `.github/copilot-instructions.md`, and the Squad guidance in `README.md` and `AGENTS.md`.

**Review requirement.** The actual author model is non-MAI, so these files require an independent review by a distinct non-author identity on `mai-code-2`. Independent `mai-code-2` review evidence is recorded in PR/session metadata and must pass before merge, with any findings fixed and re-reviewed under the lockout rules, and repository gates passing.

## Why the roster extends beyond the site

User-supplied issue context explains the ownership split. It is motivation, not a verification claim:

- #93 incomplete token reads, #94 Windows validation, #95 token/spec gates, #97 parity corpus, #98 property tests, #99 GEPA tests, #100 test typechecking: Danny owns engine changes. Livingston verifies contracts and failure paths.
- #96 npm packed consumer, #104 Action pins, #105 GEPA dependency lock: Virgil owns distribution and release boundaries and coordinates narrowly with Danny on engine dependencies.
- #101 CLI-core boundary, #103 trace-backed activation: Rusty guides the contracts. Danny implements them. Livingston verifies the evidence and never upgrades an unknown result to success.
- Merged #70 evidence ladder, #73 GitHub distribution, #77 authoring calibration, #80/#81 routing verbs, #82 Git stderr, and #63/#64 canonical validation show distinct engine, release, authoring, and QA responsibilities.

The roster and support identities are in [team.md](team.md), and area ownership is in [routing.md](routing.md). This policy authorizes no speculative fan-out and no adjacent implementation.
