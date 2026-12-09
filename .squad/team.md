# Team Roster

> Sensei: Agent Skills evidence engine, TypeScript CLI, GitHub Action, optional Python GEPA optimizer, documentation, and Astro site.

## Coordinator

| Name | Role | Notes |
|------|------|-------|
| Squad | Coordinator | Routes scoped work, clears handoffs, and enforces reviewer independence. Does not implement or author domain artifacts. |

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
| Scribe | Merges accepted decisions and writes requested logs | `.squad/agents/scribe/charter.md` | `mai-code-2-flash` |
| Ralph | Monitors explicitly assigned work; never dispatches speculatively | `.squad/agents/ralph/charter.md` | `mai-code-2-flash` |
| Rai | On-demand Responsible AI review | `.squad/agents/rai/charter.md` | `mai-code-2` |
| Fact Checker | On-demand claim verification and devil's advocate | `.squad/agents/fact-checker/charter.md` | `mai-code-2` |

Support identities are separate from the six specialists in `## Members`. No members are retired.

## Model Routing

[model-policy.md](model-policy.md) is the authoritative policy, and [routing.md](routing.md) assigns ownership. `config.json` records author defaults with supported Squad 2 keys. The conditional reviewer matrix lives only in the Markdown policy.

| Identity | Author / coordinator selector |
|----------|-------------------------------|
| Squad | `hydrafusion` (configured intent; rejected by this host) |
| Rusty | `claude-opus-5.5` |
| Linus | `claude-sonnet-5.5` |
| Basher | `claude-sonnet-5.5` |
| Livingston | `mai-code-2` |
| Danny | `gpt-6.2-sol` |
| Virgil | `gpt-6.1-terra` |

These selectors are host-advertised recommendations. Confirm availability at dispatch and never substitute one silently. Because this host rejects `hydrafusion`, Squad coordinates on inherited routing, with `model` omitted, for coordination only. Nothing about its concrete model or Fusion family is claimed. Squad does not author reviewable artifacts on that route, and the route never applies to specialists or reviewers.

Every artifact, including tests, docs, config, and cross-role work, gets a distinct non-author reviewer chosen by the **actual author model**: non-MAI → `mai-code-2`, any MAI-family → `gpt-6.2-sol`. The reviewer's selected model must differ from the author's. Unknown author models or unenforceable selectors leave the guarantee unmet. There are no exceptions. See the policy for rubber-duck rules and rejection lockout.

Rusty authored these team-policy files on explicit `claude-opus-5.5`. Independent `mai-code-2` review evidence is recorded in PR/session metadata and must pass before merge; see [provenance](model-policy.md#provenance-of-this-policy-2026-12-09).

## Project Context

- **Owner:** Shayne Boyer
- **Repository:** spboyer/sensei
- **Stack:** TypeScript / Node.js CLI, GitHub Actions / npm, optional Python GEPA, Astro / Tailwind CSS / GitHub Pages
- **Description:** Validates portable skill frontmatter, host compatibility, and resource graphs, keeping static advice separate from observed behavioral evidence.
- **Created:** 2026-02-09
- **Worktree strategy:** Worktree-local. Curated policy is reviewed source. Runtime logs, histories, inbox, and memory stay out of protected-branch PRs. Historical decisions remain intact.
- **Scope:** One accountable owner per outcome, plus only the bounded collaboration it needs. Rusty clears blockers and resolves ownership disputes.
