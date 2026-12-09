# Team Roster

> Sensei — Agent Skills evidence engine, TypeScript CLI, GitHub Action, optional Python GEPA optimizer, documentation, and Astro site.

## Coordinator

| Name | Role | Notes |
|------|------|-------|
| Squad | Coordinator | Routes scoped work, clears handoffs, and enforces reviewer independence; does not implement domain work. |

## Members

| Name | Role | Charter | Status |
|------|------|---------|--------|
| Rusty | Lead / Architecture | `.squad/agents/rusty/charter.md` | ✅ Active |
| Linus | Site / Frontend Engineer | `.squad/agents/linus/charter.md` | ✅ Active |
| Basher | Docs / Skill Authoring / Content | `.squad/agents/basher/charter.md` | ✅ Active |
| Livingston | Evidence and Test Engineer | `.squad/agents/livingston/charter.md` | ✅ Active |
| Danny | Core Engine Engineer | `.squad/agents/danny/charter.md` | ✅ Active |
| Virgil | Release / DevOps Engineer | `.squad/agents/virgil/charter.md` | ✅ Active |

## Support (not issue-label members or routing destinations)

| Name | Bounded purpose | Charter | Default selector |
|------|-----------------|---------|------------------|
| Scribe | Accepted decision merging and requested logging | `.squad/agents/scribe/charter.md` | `mai-code-2-flash` |
| Ralph | Requested work monitoring; no speculative dispatch | `.squad/agents/ralph/charter.md` | `mai-code-2-flash` |
| Rai | On-demand Responsible AI review | `.squad/agents/rai/charter.md` | `mai-code-2` |
| Fact Checker | On-demand claim verification / devil's advocate | `.squad/agents/fact-checker/charter.md` | `mai-code-2` |

Support identities do not expand the six-specialist `## Members` roster. No members are retired.

## Model Routing

The authoritative project policy is [model-policy.md](model-policy.md); dispatch ownership is in [routing.md](routing.md).
Supported Squad 2 configuration in `config.json` records author defaults; the Markdown policy records the conditional reviewer matrix.
See the [migration caveat](model-policy.md#migration-caveat-2026-12-09) for verified casting preservation, parent-reported validation limits, and the still-unmet host-opaque author review guarantee.

| Identity | Author / coordinator selector |
|----------|-------------------------------|
| Squad | `hydrafusion` (configured intent; rejected by the current host) |
| Rusty | `claude-opus-5.5` |
| Linus | `claude-sonnet-5.5` |
| Basher | `claude-sonnet-5.5` |
| Livingston | `mai-code-2` |
| Danny | `gpt-6.2-sol` |
| Virgil | `gpt-6.1-terra` |

The coordinator explicitly authorized omitting `model` for **Squad only** after this host rejected `hydrafusion`. This execution inherits host routing; its concrete model and Fusion underlying family are unverified. Do not claim successful Fusion selector enforcement. This is not permission to silently inherit for specialists or reviewers.

For **every artifact**, including tests, docs, config, and cross-role work, select a distinct non-author reviewer identity using the **actual author model**: non-MAI → `mai-code-2`; any MAI-family author → `gpt-6.2-sol`. The reviewer selected model must also differ from the actual author model. Record actual selections and fallbacks; unknown authors or unenforceable selectors leave the guarantee unmet. See the policy for rejection lockout and rubber-duck rules.

## Project Context

- **Owner:** Shayne Boyer
- **Repository:** spboyer/sensei
- **Stack:** TypeScript / Node.js CLI, GitHub Actions / npm, optional Python GEPA, Astro / Tailwind CSS / GitHub Pages
- **Description:** Validate portable skill frontmatter, host compatibility and resource graphs; keep static advice separate from observed behavioral evidence.
- **Created:** 2026-02-09
- **Worktree strategy:** Worktree-local. Curated policy is reviewed source; runtime logs, histories, inbox, and memory stay out of protected-branch PRs. Historical decisions remain intact.
- **Scope:** One accountable owner per outcome; add only bounded necessary collaboration. Rusty clears blockers and resolves ownership disputes.
