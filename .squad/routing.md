# Work Routing

Choose one accountable specialist by the outcome, not the file extension or a stale site-only roster.
Apply [model-policy.md](model-policy.md) to all authored artifacts and reviews.

## Routing Table

| Work type / issue area | Accountable owner | Examples / bounded collaboration |
|------------------------|-------------------|----------------------------------|
| Architecture, scope, priorities, blocker clearing | Rusty | Cross-cutting contracts, ownership disputes, project structure; preserve Rusty's blocker-clearing role |
| `area:scoring`, `area:evidence`, `area:host-compat`, `area:analysis`, `area:tokens`, `area:gepa` | Danny | TypeScript scoring/parsing/evidence/repository analysis/token tooling; Python GEPA; Livingston supplies bounded QA |
| `area:site` | Linus | Astro components, layouts, Tailwind, responsive behavior, accessibility implementation |
| `area:skill`, `area:docs` | Basher | Root skill and references, authoring guidance, contributor/public docs, copy and visual direction |
| `area:action`, `area:release` | Virgil | GitHub Action, npm packaging/distribution, CI, release automation, telemetry when applicable |
| Evidence verification, test engineering, QA | Livingston | Regression/property/parity tests, Windows validation, packed consumer checks, test typechecking, activation traces |
| Artifact review (all areas) | Qualified non-author specialist | Rusty may review except his own work; Livingston or another qualified specialist reviews Rusty's work. Select the review model by actual author, not reviewer default. |

## Rules

1. **One accountable owner.** Split only independently deliverable outcomes. A test contribution does not transfer Danny's core-engine ownership or Virgil's release ownership.
2. **No speculative work.** Do not eagerly spawn downstream tests, broad panels, or every potentially useful agent. Add contributors only for concrete bounded needs; "Team" does not mean automatic fan-out.
3. **Support is bounded and separate.** Scribe logs/merges accepted decisions only when needed; Ralph monitors only assigned work. Rai and Fact Checker are on-demand support, not routing destinations or issue-label members.
4. **Quick facts** may be answered directly by the coordinator. Escalate unmatched work, ownership disputes, and blockers to Rusty.
5. **Every artifact requires independent review.** This includes tests, docs, configuration, policy, and cross-role contributions. Use the actual-author matrix in `model-policy.md`, not a fixed reviewer model or file-type exception.
6. **Dispatch evidence matters.** Verify author and reviewer selectors at dispatch and record actual models/fallbacks. The current inherited-routing exception is for Squad only.
7. **Rejection lockout.** The rejected author cannot produce or contribute to the immediate revision. A different author revises; that revision author cannot then approve it. Choose a separate qualified reviewer under the same actual-model rules.
8. **Stay in scope.** Report adjacent discoveries separately and seek authorization before implementation. Preserve repository validation and merge gates.
