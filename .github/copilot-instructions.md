# Copilot Instructions

Follow `AGENTS.md` as the canonical contributor guidance for this repository. This file summarizes the highest-impact rules for GitHub Copilot and Copilot Coding Agent.

## Squad policy

Use [.squad/model-policy.md](../.squad/model-policy.md) and [.squad/routing.md](../.squad/routing.md) for role defaults and scoped ownership. Every artifact, including tests, docs, config, and cross-role work, needs a distinct non-author reviewer chosen by the **actual author model**: non-MAI → `mai-code-2`; any MAI-family → `gpt-6.2-sol`. The reviewer's selected model must differ from the author's. Record actual models and fallbacks; unknown authors or unenforceable selectors leave the guarantee unmet. A reviewer cannot author the immediate revision and then approve it. No exceptions apply. Selectors are confirmed at dispatch, never silently substituted. The host rejects `hydrafusion`; the Squad coordinator may inherit host routing for coordination only, which establishes no concrete Fusion model and never covers authoring, specialists, or reviewers.

## Project Context

This repository is **Sensei**, an evidence engine for Agent Skills. It validates
portable frontmatter, host profiles, resource graphs, and optional observed
behavior. The root `SKILL.md` is the runtime skill; `README.md` is human-facing
documentation; `references/` contains progressive-disclosure docs; `scripts/`
contains the TypeScript CLI, repository analyzer, behavioral evaluator, and
optional GEPA optimizer.

## Skill Authoring Rules

- Keep `SKILL.md` focused on operational instructions, not README-style documentation.
- Put detailed explanations, examples, and templates under `references/`.
- Preserve Agent Skills frontmatter format:

  ```yaml
  ---
  name: skill-name
  description: "**WORKFLOW SKILL** - What the skill does. WHEN: \"trigger 1\", \"trigger 2\", \"trigger 3\". INVOKES: tools used. FOR SINGLE OPERATIONS: when to bypass."
  ---
  ```

- Prefer positive routing with `WHEN:` / `USE FOR:` trigger phrases.
- Default to concise positive scope; test negative boundaries with near-miss prompts.
- Keep description fields under 1024 characters.
- Use inline double-quoted descriptions, not folded YAML scalars.
- Use skill type prefixes consistently: `**WORKFLOW SKILL**`, `**UTILITY SKILL**`, or `**ANALYSIS SKILL**`.

These routing labels, type prefixes, inline description style, 150-character/60-word
targets, and 500-token target are Sensei conventions, not portable-spec requirements.
Do not pad useful short descriptions. The standard requires `name` and `description`;
missing license/version is advisory only. Keep `specChecks` separate from optional
`checks`, preserve normalized `findings` and `profiles`, and distinguish static
scoring/repository analysis/GEPA keyword fitness from observed host activation.
See `references/portability.md` for host-specific limitations.

## Token and Scoring Expectations

- Target `SKILL.md` at about 500 tokens; enforce repository-configured check limits.
- Keep `references/*.md` near 2000 tokens or less.
- Target Medium-High or High advisory score:
  - Medium-High: trigger phrases with a concise description.
  - High: Medium-High plus routing clarity such as `INVOKES:` and `FOR SINGLE OPERATIONS:`.

## Validation Commands

Run the narrowest relevant checks after changes:

```bash
npm run tokens -- check [paths...]
npm run tokens -- score .
npm run tokens -- analyze . --root .
npm run validate
```

Use `npm run tokens -- count [paths...]`, `npm run tokens -- suggest [paths...]`, or `npm run tokens -- compare [refs...]` when working on token budgets or optimization.

## Change Guidelines

- Make focused changes and avoid unrelated rewrites.
- Update docs only when they are directly related to the change.
- Reuse existing patterns in `scripts/src/tokens/commands/` before adding new helpers.
- If adding test framework support, add a template under `references/test-templates/` and document it in `references/configuration.md`.
- For MCP-aware skills, include tool prerequisites, fallback guidance, and collision checks as described in `references/mcp-integration.md`.
