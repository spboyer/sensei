# Copilot Instructions

Follow `AGENTS.md` as the canonical contributor guidance for this repository. This file summarizes the highest-impact rules for GitHub Copilot and Copilot Coding Agent.

## Direct implementation and review

Implement PR changes directly; do not delegate to Squad or role-play its agents.
Every PR gets exactly one independent agent-run code review from a different model
family than the author, in addition to any reviews required by repository rules.
Use `gpt-6.2-sol` for MAI-family authors and `mai-code-2` for non-MAI authors.
The reviewer must not author the revision being reviewed.
Record the actual author and reviewer models in the PR.
If either actual model family is unknown or the reviewer selector was not
enforced, the review does not count.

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
