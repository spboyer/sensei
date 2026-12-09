# Work Routing

Choose one accountable specialist by outcome, not by file extension. Apply [model-policy.md](model-policy.md) to every authored artifact and every review.

## Routing Table

| Work type / issue area | Accountable owner | Scope and bounded collaboration |
|------------------------|-------------------|---------------------------------|
| Architecture, scope, priorities, blockers, ownership disputes | Rusty | Cross-cutting contracts and project structure. Rusty clears blockers and settles ownership |
| `area:scoring`, `area:evidence`, `area:host-compat`, `area:analysis`, `area:tokens`, `area:gepa` | Danny | TypeScript scoring, parsing, evidence, repository analysis, and token tooling; Python GEPA. Livingston adds bounded QA when needed |
| `area:site` | Linus | Astro components, layouts, Tailwind, responsive behavior, accessibility implementation |
| `area:skill`, `area:docs` | Basher | Root skill and references, authoring guidance, contributor and public docs, copy and visual direction |
| `area:action`, `area:release` | Virgil | GitHub Action, npm packaging and distribution, CI, release automation, telemetry when applicable |
| Evidence verification, test engineering, QA | Livingston | Regression, property, and parity tests; Windows validation; packed-consumer checks; test typechecking; activation traces |
| Artifact review (all areas) | Qualified non-author specialist | Selected by the actual author's model, not the reviewer's default. Rusty reviews others' work; Livingston or another qualified specialist reviews Rusty's |

## Rules

1. **One accountable owner.** Split work only into independently deliverable outcomes. Contributing tests does not transfer Danny's engine ownership or Virgil's release ownership.
2. **No speculative work.** Add a contributor only for a concrete, bounded need. "Team" never means automatic fan-out.
3. **Support stays bounded.** Scribe merges accepted decisions or logs only on request. Ralph monitors only assigned work. Rai and Fact Checker run on demand. None of them are routing destinations or issue-label members.
4. **Quick facts** can be answered directly by the coordinator. Unmatched work, ownership disputes, and blockers go to Rusty.
5. **Every artifact gets independent review.** That includes tests, docs, configuration, policy, and cross-role contributions. Use the actual-author matrix in `model-policy.md`. There are no file-type or migration exceptions.
6. **Record dispatch evidence.** Confirm author and reviewer selectors at dispatch, and record actual models and any authorized fallback. The coordinator's inherited routing covers coordination only, never authoring or review.
7. **Rejection lockout.** A rejected author may not produce or advise on the immediate revision. A different identity revises, and the rejecting reviewer may not author that revision and then approve it. Pick the next reviewer under the same matrix.
8. **Stay in scope.** Report adjacent discoveries separately and get authorization before implementing them. Repository validation and merge gates still apply.
