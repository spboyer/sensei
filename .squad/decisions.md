# Decisions

> Shared team brain. All agents read this. Scribe merges new decisions from the inbox.

### 2026-02-09: Project stack and approach
**By:** Squad (Coordinator)
**What:** Sensei GitHub Pages site uses Astro + Tailwind CSS, deployed via GitHub Actions to gh-pages branch. Single landing page to start, expandable later. Danish minimalist design with black/gray/orange palette.
**Why:** User chose Astro for extensibility (Markdown support, component islands, zero JS by default). Single page keeps initial scope tight.

### 2026-02-09: Git worktree strategy
**By:** Squad (Coordinator)
**What:** Use git worktrees to separate gh-pages work from main branch. Squad state stays on main. Site development happens in a worktree checked out to a feature branch, with build output deployed to gh-pages.
**Why:** Preserves Squad team state on main branch. Worktrees allow parallel branch work without stashing or losing context.

### 2026-02-09: Tailwind v4 via @tailwindcss/vite (not @astrojs/tailwind)
**By:** Rusty
**What:** Astro 5.x ships with Vite 6. Tailwind CSS v4 integrates via `@tailwindcss/vite` plugin, not the legacy `@astrojs/tailwind` Astro integration. Theme configuration uses CSS `@theme` directives in `docs/src/styles/global.css` instead of a `tailwind.config.mjs` JS file.
**Why:** `@astrojs/tailwind` targets Tailwind v3 and is incompatible with Tailwind v4's CSS-first configuration model. The Vite plugin is the officially recommended path for Tailwind v4 in any Vite-based framework.

### 2026-02-09: GitHub Pages deploy workflow structure
**By:** Rusty
**What:** Deploy workflow at `.github/workflows/deploy-pages.yml` uses a two-job pattern: `build` (checkout → setup-node → npm ci → build → upload-pages-artifact) and `deploy` (deploy-pages). Triggers on push to main when `docs/**` changes, plus manual `workflow_dispatch`.
**Why:** Two-job split follows GitHub's recommended pattern for Pages deployment. The `concurrency` group with `cancel-in-progress: false` prevents deploy races. Node 22 matches current LTS.

### 2026-02-09: Site lives in docs/ subdirectory
**By:** Rusty
**What:** The Astro project lives in `docs/` within the repo, not at root. The worktree at `C:\Users\shboyer\GitHub\sensei-site` on branch `feat/gh-pages-site` isolates site work from main.
**Why:** Keeps the skill project root clean. The `docs/` convention is well-understood and GitHub Pages supports it natively. Worktree strategy preserves Squad state on main without branch-switching gymnastics.

### 2026-02-09: Landing page component architecture
**By:** Linus
**What:** Built 7 Astro components composing the full landing page. Each component is self-contained with its own data, markup, and scripts. No shared state, no external JS dependencies. Copy-to-clipboard uses navigator.clipboard with unique element IDs to avoid collisions when the pattern appears twice (Hero + QuickStart).
**Why:** Zero-JS default is Astro's strength — inline scripts only hydrate what's needed. Unique IDs prevent DOM conflicts without adding a framework. Self-contained components mean any section can be reordered, removed, or extracted without side effects.

### 2026-02-09: Manual YAML syntax highlighting over Shiki/Prism
**By:** Linus
**What:** BeforeAfter.astro uses hand-crafted `<span>` elements with Tailwind color classes for YAML highlighting instead of a syntax highlighting library.
**Why:** Adding Shiki or Prism would introduce build-time dependencies and increase bundle complexity for exactly two code blocks. The manual approach uses three colors (orange for keys, light-gray for values, mid-gray for comments/parens) which matches the site's restrained palette perfectly. Trade-off: harder to maintain if examples change, but these are stable reference examples.

### 2026-02-09: Section spacing rhythm
**By:** Linus
**What:** All sections use `py-24 md:py-32 px-6` with content constrained to `max-w-5xl mx-auto` (hero uses `max-w-4xl` for tighter reading width). Dividers are near-invisible `<hr>` elements at `border-mid-gray/10`.
**Why:** Consistent vertical rhythm is the backbone of Danish minimalist design. The generous padding creates breathing room without decorative elements. The narrower hero container keeps the tagline from stretching too wide on desktop — every line should feel intentional, not accidental.

### 2026-02-09: External links require target and rel attributes
**By:** Livingston (Tester)
**What:** All external links on the site must include `target="_blank"` and `rel="noopener noreferrer"`. QA pass found QuickStart.astro was missing both; now consistent across all components.
**Why:** Security (noopener prevents reverse tabnapping) and consistency. Any future components with external links must follow this pattern.

### 2026-02-09: SEO meta tags added to BaseLayout
**By:** Livingston (Tester)
**What:** BaseLayout.astro now includes Open Graph tags (og:title, og:description, og:type, og:url, og:image), Twitter card tags (twitter:card, twitter:title, twitter:description), and a meta description tag.
**Why:** Required for link previews on social media and search engine indexing. Were completely missing from the initial build.

### 2026-02-09: Enable GitHub Pages before deploy workflow can succeed
**By:** Rusty
**What:** The `deploy-pages.yml` workflow build job passes, but the deploy job fails with `404 Not Found` because GitHub Pages is not enabled on the `spboyer/sensei` repository. Owner must go to **Settings → Pages → Build and deployment → Source** and select **"GitHub Actions"**. After enabling, either re-run the failed workflow or push any change to `docs/` to trigger a new deploy. The site URL will be `https://spboyer.github.io/sensei/`.
**Why:** The `actions/deploy-pages@v4` action requires the Pages API to be enabled on the repo. This is a one-time manual step that can't be done via git — it's a repo settings change. Once enabled, all future pushes to `main` touching `docs/**` will auto-deploy.

### 2026-02-09: Social and article content formatting rules
**By:** Basher (consolidated 2026-02-18)
**What:** Three content types with distinct formatting rules: (1) **LinkedIn feed posts** — plain text only (no markdown), links in first comment not post body, personal voice ("I built"). (2) **LinkedIn Articles** — markdown OK for headers, bold/italic, code blocks, but **no tables** (render as broken text). Use bold-label definition lists (`**Label** — Description.`) instead. (3) **X posts** — thread format, 280 char limit per tweet, 0-1 hashtags. All content uses Shayne's personal voice.
**Why:** LinkedIn feed posts and Articles have completely different rendering engines — conflating them causes either broken feed posts or stripped-down articles. Feed post links are penalized by the algorithm. Tables in Articles render as broken text blobs. Personal voice drives higher engagement. These rules are permanent content standards.

### 2026-02-18: SkillsBench evidence base added as reference document
**By:** Basher
**What:** Created `references/skillsbench.md` summarizing SkillsBench paper (arXiv:2602.12670) findings. Updated `README.md` intro with 2-sentence evidence summary and added paper to References section. Document is 859 tokens (under 2000 limit).
**Why:** Sensei's design decisions (token budgets, 2–3 module focus, scoring levels, anti-pattern detection) now have empirical backing from a 7,308-trajectory benchmark. The self-generation warning (F3: -1.3pp) directly validates Sensei's approach of scoring human-authored skills rather than auto-generating them. Any future design debates can reference this evidence base instead of arguing from intuition.

### 2026-02-18: User directive — model usage for SkillsBench implementation
**By:** Shayne Boyer (via Copilot)
**What:** All coders must use Opus 4.6 model. All code review must use GPT-5.3-Codex. Fix any issues found during review before merging.
**Why:** User request — captured for team memory

### 2026-02-18: Score module test patterns use temp directories for filesystem isolation
**By:** Livingston
**What:** `score.test.ts` uses `mkdtempSync`/`rmSync` in `beforeEach`/`afterEach` for tests that need filesystem access (`checkModuleCount`, `scoreSkill`). Pure function checks (`classifyComplexity`, `checkProceduralContent`, `checkOverSpecificity`, `checkNegativeDeltaRisk`) take strings/numbers directly — no filesystem mocking needed. All 40 tests pass alongside the existing 12 in `types.test.ts`.
**Why:** Temp directories are more reliable than `vi.mock('node:fs')` for integration-level checks that actually read directory listings. Pure function testing for the remaining checks keeps tests fast and deterministic. This pattern should be followed for any future filesystem-dependent scoring checks.

### 2026-02-18: SkillsBench advisory scoring checks added
**By:** Rusty
**What:** Added 5 advisory checks (11–15) to `references/scoring.md` based on SkillsBench paper findings. Checks cover module count optimization (2–3 optimal), complexity classification (detailed > comprehensive), negative delta risk detection, procedural content quality, and over-specificity warnings. These are advisory-only — they do not change the existing Low/Medium/Medium-High/High scoring levels. Includes a summary table mapping each check to paper evidence.
**Why:** SkillsBench (arXiv:2602.12670) provides the first large-scale empirical evidence on what makes skills effective vs harmful. Key finding: excessive documentation actually hurts performance (−2.9pp for comprehensive skills). These checks encode those findings so Sensei can warn users before they over-engineer their skills. Kept file at 1996/2000 tokens through aggressive compression.

### 2026-02-17: Blog post examples must use generic/themed references, not internal Azure tools
**By:** Basher
**What:** INVOKES and FOR SINGLE OPERATIONS examples in sensei-launch.md must use the pdf-processor theme (pdf-tools MCP, file-system) — not Azure-specific MCP tools (azure-azd, azure-deploy). The Anthropic reference uses "informed by" framing, not "builds on."
**Why:** The blog post is public-facing. Azure-internal MCP tool names mean nothing to external readers and create a false impression that Sensei is Azure-specific. All examples in a post should use a consistent theme — the pdf-processor skill is the running example throughout, so INVOKES/FOR SINGLE OPERATIONS must match. The Anthropic framing matters because Sensei draws from multiple specification influences; over-crediting one source misrepresents the project's origins. These fixes were approved once and lost to a rewrite — this decision prevents a third occurrence.

### 2026-02-17: docs/README.md documents actual project, not Astro boilerplate
**By:** Basher
**What:** Replaced the default Astro Starter Kit README with project-specific documentation covering structure, commands, deployment, design system (palette tokens, typography, spacing conventions), component inventory, and implementation notes. No emoji section headers — clean, scannable, developer-focused.
**Why:** The boilerplate README was actively misleading — it described a generic Astro project, not the Sensei site. Any contributor opening `docs/` would get zero useful context about the palette, the deployment pipeline, or why Tailwind v4 uses `@tailwindcss/vite` instead of the Astro integration. The new README pulls from decisions.md so the documented design system matches what was actually decided and built.

### 2026-02-18: Score subcommand documented in README.md and AGENTS.md
**By:** Basher
**What:** Added `npm run tokens -- score [skillDir]` to both README.md (Using Scripts Directly + Token Budget sections) and AGENTS.md (repo tree, Testing Changes, CLI Reference). README.md now at 4074/4200 tokens; AGENTS.md at 1553/2000 tokens.
**Why:** Pre-PR documentation polish. The `score` command runs 5 SkillsBench-informed advisory checks (module count, complexity, negative delta risk, procedural content, over-specificity). Developers need to discover it alongside the existing `count`/`check`/`suggest`/`compare` commands. Kept additions minimal — README has only ~126 tokens of remaining headroom, so any future README additions need to be offset by trimming elsewhere.

### 2026-02-18: v1.0.0 release created
**By:** Basher
**What:** Created v1.0.0 GitHub Release at https://github.com/spboyer/sensei/releases/tag/v1.0.0 with structured release notes covering all Sensei capabilities. Advisory scoring checks (module count, complexity, procedural quality, over-specificity, negative delta risk) presented as Sensei's built-in intelligence — not as external integration or paper reference.
**Why:** Per Shayne's directive, features are framed as what Sensei does natively. The release notes use a clean developer-focused tone: intro → 7 feature bullets → quick start → Anthropic spec note. This framing decision applies to all future public-facing content about Sensei's advisory checks.

### 2026-02-18: Sensei audit of agent-customization (microsoft/vscode-copilot-chat)
**By:** Rusty
**What:** Audited VS Code's agent-customization skill and identified three frontmatter additions to reach High score: (1) add `**WORKFLOW SKILL**` type prefix, (2) add INVOKES clause (Git, shell, YAML parser), (3) add FOR SINGLE OPERATIONS fallback guidance (~15 min combined effort). Secondary finding: 6 reference modules (14.4KB) incurs −2.9pp SkillsBench penalty; consolidation to 2–3 modules would yield +13.7pp net gain (medium effort, future iteration).
**Why:** Sensei's scoring methodology and SkillsBench-informed advisory checks are portable to external skills. Module count impact (Li et al. arXiv:2602.12670) is empirically validated; 6 refs → 2–3 refs is data-justified optimization. Knowledge capture: decision trees that burden users with task classification ("Instructions vs Skill?") harm performance (16/84 tasks); antidote is affirmative "Use when:" guidance before anti-patterns.

### 2026-02-19: Agent-customization frontmatter rewrite and reference consolidation
**By:** Basher
**What:** Rewrote agent-customization skill frontmatter for microsoft/vscode-copilot-chat to reach High Sensei score: added `**WORKFLOW SKILL**` prefix, DO NOT USE FOR anti-triggers (general coding, runtime debugging, MCP config, extension dev), INVOKES clause (file system tools, ask-questions, subagents), and FOR SINGLE OPERATIONS fallback guidance. Consolidated 6 reference files into 3: instructions.md + workspace-instructions.md + prompts.md → file-customizations.md; agents.md + skills.md → agent-extensibility.md; hooks.md unchanged. Restructured Quick Reference table from 6 rows to 3 category-grouped rows. Added Common Pitfalls section covering YAML silent failures, applyTo scope burn, and description discovery surface.
**Why:** SkillsBench empirical data (Li et al. arXiv:2602.12670) shows 6+ reference modules incur −2.9pp penalty; 2–3 modules yield +13.7pp net gain. Frontmatter additions (anti-triggers, routing) address Sensei's core scoring factors. GPT-5.3-Codex review found and fixed 2 issues before PR #3866 opened: missing ~/.claude/skills/ path in folder structure, dropped optional frontmatter fields (created_at, updated_at) in agent.yaml spec. Score improved from Medium → High.

### 2026-02-19: Remove SkillsBench branding from output-facing files

**By:** Basher (per Shayne's directive)
**What:** Stripped all SkillsBench branding, arXiv citations, author names, and paper-specific attribution from output-facing files (SKILL.md, README.md, AGENTS.md, references/scoring.md, references/examples.md). Kept all practical guidance — module count thresholds, complexity tiers, advisory checks, anti-patterns. Replaced pp (percentage point) numbers with plain-language equivalents in user-facing docs. `references/skillsbench.md` left intact as internal knowledge but no longer linked from any output file.

**Files changed:**
- **SKILL.md** — Removed "(per SkillsBench research)" from budget guidelines; removed skillsbench.md reference link
- **README.md** — Removed SkillsBench evidence sentence from intro; simplified score command comment; removed SkillsBench paper from References section
- **AGENTS.md** — Removed skillsbench.md from repo tree; simplified score.ts, score command, and CLI reference comments
- **references/scoring.md** — Renamed "SkillsBench Advisory Checks" → "Advisory Checks"; removed arXiv attribution; replaced pp numbers with practical language in checks 11–12 and summary table
- **references/examples.md** — Removed "(SkillsBench)" from anti-pattern heading; replaced pp numbers with practical language

**Why:** Per Shayne's directive: internal research stays internal. SkillsBench references confuse external teams and create maintenance burden when cited in PRs or docs they interact with. The v1.0.0 release decision already established that advisory checks are framed as Sensei's built-in intelligence. This change makes that framing consistent across all files. All token limits verified passing after changes.

### 2026-02-19: No SkillsBench references in Sensei output
**By:** Shayne Boyer (via Copilot)
**What:** Sensei must never reference SkillsBench research, arXiv citations, or internal benchmark data in any external-facing output — PRs, PR descriptions, reports, recommendations, or before/after summaries. Internal research stays internal.
**Why:** User directive — SkillsBench is Sensei-internal research that confuses external teams (e.g., Harald's VS Code team) and creates maintenance burden when cited in PRs they own.


### 2026-02-20: Model selection — cost is not a constraint
**By:** Shayne Boyer (via Copilot)
**What:** Optimize model assignments for quality and speed per role. Cost is not an issue.
**Why:** User request — team should use the best available models for each role's needs.

### 2026-10-29: Current role-based model routing supersedes fixed assignments
**By:** Rusty, per Shayne Boyer's current direction
**What:** Default to Auto / inherited runtime routing by omitting model overrides. This respects Copilot Fusion when the host/user exposes and selects it; no Fusion model ID is defined here. Configure `gpt-6.1-sol` for lead/architecture and complex implementation, `claude-sonnet-5.5` for content/visual review and independent QA, and inherited routing for Scribe (`claude-haiku-5.5` only when explicitly chosen by the user). Apply preferences only where current tool support and runtime override instructions permit; omit other override fields unless explicitly requested/configured. Report unavailable explicit requirements instead of silently substituting models.
**Why:** Shayne requested more recent, role-appropriate models and allowed Copilot Fusion as a sensible default. These are practical preferences using currently advertised IDs, not benchmark claims or promises of availability on every host.
**Supersedes:** The fixed Opus 4.6 coder / GPT-5.3-Codex reviewer assignments in the 2026-02-18 model directive and all older model assignments, catalogs, cost-first defaults, complexity bumps, and silent fallback chains. The 2026-02-20 quality/speed priority remains; cost does not dictate routing. Historical decisions remain intact, and all unrelated governance (including review/fix requirements) is unchanged. Current policy lives in `.ai-team/team.md`, refined by agent charters and enforced by `.github/agents/squad.agent.md`.

### 2026-10-29: User-authorized curated policy exception to protected-branch guard
**By:** Rusty, per Shayne Boyer's explicit approval
**What:** Allow reviewed `.ai-team/team.md`, `.ai-team/decisions.md` (the authoritative policy ledger), and `.ai-team/agents/<one-level-agent>/charter.md` updates in PRs to `main` and `preview`. Continue blocking histories, logs, inbox, casting, all other team state, and `team-docs`. Keep removals allowed and check renames by destination. Enforce the exact path policy with a shared predicate and regression tests; do not disable the guard or require custom labels.
**Why:** PR #24 exposed that the blanket guard rejected curated policy already tracked on main. Shayne explicitly selected "Allow reviewed charter/model-policy updates on main, while still blocking runtime logs and state (Recommended)". This narrowly supersedes the blanket team-file ban without broadening the model-policy task or authorizing runtime-state merges.
**Source:** User approval relayed in this session; https://github.com/spboyer/sensei/pull/24.

### 2026-12-09: Sensei six-specialist ownership and actual-author review policy

**By:** Rusty (authored on explicit `claude-opus-5.5`), per scope approved by Shayne Boyer and relayed by the coordinator.

**What:** Ownership now covers the whole project, not just the Astro site. There are six active specialists:

| Specialist | Role | Default selector |
|------------|------|------------------|
| Rusty | Lead / Architecture | `claude-opus-5.5` |
| Linus | Site / Frontend | `claude-sonnet-5.5` |
| Basher | Docs / Skill Authoring / Content | `claude-sonnet-5.5` |
| Livingston | Evidence and Test Engineer | `mai-code-2` |
| Danny | Core Engine Engineer (TypeScript scoring, parsing, evidence, repository analysis, tokens; Python GEPA) | `gpt-6.2-sol` |
| Virgil | Release / DevOps (npm, Action, CI, packaging, telemetry when applicable) | `gpt-6.1-terra` |

No members are retired. Scribe and Ralph are bounded logging and monitoring support on `mai-code-2-flash`. Rai and Fact Checker are on-demand support on `mai-code-2`. Support identities are not routing destinations or issue-label members. Selectors are host-advertised recommendations: confirm them at dispatch and never substitute silently.

**Review rule (every artifact, no exceptions):** Tests, docs, config, policy, and cross-role work each get a distinct, qualified non-author reviewer selected by the **actual author model**: known non-MAI → `mai-code-2`; any MAI-family → `gpt-6.2-sol`. The reviewer's selected model must differ from the author's. Rusty reviews others; Livingston or another qualified specialist reviews Rusty. Rubber-duck consultation uses `mai-code-2-flash`, or `gpt-6.2-sol` when the author is exactly `mai-code-2-flash`. A rejected author cannot contribute to the immediate revision, and the rejecting reviewer cannot author that revision and then approve it. Record actual models and authorized fallbacks. An unknown author model or an unenforceable selector leaves the guarantee unmet. Distinct selectors do not prove distinct underlying Fusion families.

**Coordinator routing:** `defaultModel: "hydrafusion"` is configured intent, but this host rejected it. The coordinator may omit `model` to inherit host routing for **coordination only**. That route claims no concrete Fusion model or family, never authors reviewable artifacts, and never applies to specialists or reviewers.

**Provenance:** Rusty re-authored the team-policy files for the Squad 2.x migration PR on explicit `claude-opus-5.5`, replacing earlier host-opaque authorship. The one-time migration review exception was revoked before merge and has been removed; no exception applies. The required independent `mai-code-2` review by a distinct non-author identity is recorded in PR/session metadata and must pass, with findings fixed and re-reviewed, before merge. Mechanical CLI migration steps (casting archive and pair, workflow restoration) belong to the parent coordinator and are recorded in `.squad/model-policy.md`.

**Why:** Recent engine, evidence, distribution, and authoring work (#63–#105) needs owners beyond the old site-only roster. Engine areas go to Danny with bounded Livingston QA, site to Linus, skill and docs to Basher, Action and release to Virgil, and Rusty keeps blocker clearing. No speculative downstream work. Model choices are role-fit judgments, not benchmark claims.

**Supersedes:** Older model assignments, the 2026-10-29 inherited-default model policy, site-only ownership, automatic fan-out, and automatic support dispatch where they conflict. Earlier entries stay as historical record. Unrelated governance and validation and merge gates remain in force. Current policy: `.squad/model-policy.md`, `.squad/team.md`, `.squad/routing.md`, and the supported version-1 `.squad/config.json`.