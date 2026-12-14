# Sensei — Site

Marketing and documentation site for [Sensei](https://spboyer.github.io/sensei/).

Built with Astro 7.x and Tailwind CSS v4 on Node.js 22.23.4 or newer.
Single-page static output with small client-side clipboard handlers; no client
framework.

## Project Structure

```text
docs/
├── astro.config.mjs          # Site config (base: /sensei, static output)
├── package.json
├── public/                    # Static assets
├── src/
│   ├── components/
│   │   ├── Hero.astro         # Tagline, install command, copy-to-clipboard
│   │   ├── Problem.astro      # "Why skills fail" pain point
│   │   ├── HowItWorks.astro   # Six-step Ralph loop
│   │   ├── BeforeAfter.astro  # Vague-to-specific YAML transformation
│   │   ├── ScoringLevels.astro # Advisory rubric, distinct from spec checks
│   │   ├── EvidenceProfiles.astro # Six independent evidence profiles
│   │   ├── Evaluation.astro   # Optional trusted-adapter evaluation
│   │   ├── QuickStart.astro   # Install + run commands, copy-to-clipboard
│   │   └── Footer.astro       # Links, copyright
│   ├── layouts/
│   │   └── BaseLayout.astro   # <head>, OG/Twitter meta tags, global styles
│   ├── pages/
│   │   └── index.astro        # Single landing page composing all components
│   └── styles/
│       └── global.css         # Tailwind v4 @theme directives (palette, typography)
└── tsconfig.json
```

## Commands

Run from the `docs/` directory:

| Command           | Action                                              |
| :---------------- | :-------------------------------------------------- |
| `npm install`     | Install dependencies                                |
| `npm run dev`     | Local dev server at `localhost:4321/sensei/`         |
| `npm run build`   | Production build to `dist/` (HTML + clipboard JS)   |
| `npm run preview` | Preview the production build locally before deploy  |

## Deployment

GitHub Actions auto-deploys on push to `main` when `docs/**` changes.

- **Workflow:** `.github/workflows/deploy-pages.yml`
- **Preview workflow:** `.github/workflows/squad-docs.yml` runs on `preview` changes or manually; its build fails unless generated assets use the `/sensei/` base and exist in the artifact. Both workflows build the Astro site and upload `docs/dist`.
- **Pattern:** Two-job build + deploy (checkout → build → upload artifact → deploy-pages)
- **Trigger:** Push to `main` (`docs/**` path filter) + manual `workflow_dispatch`
- **Prerequisite:** GitHub Pages source must be set to "GitHub Actions" in repo settings

## Design System

Danish minimalist. Black ground, restrained palette, generous whitespace.

### Palette

| Token              | Value     | Usage                        |
| :----------------- | :-------- | :--------------------------- |
| `--color-black`    | `#0a0a0a` | Page background              |
| `--color-dark-gray`| `#1a1a1a` | Card / section backgrounds   |
| `--color-mid-gray` | `#6b7280` | Secondary text, dividers     |
| `--color-light-gray`| `#f5f5f5`| Primary text                 |
| `--color-orange-accent` | `#f97316` | CTAs, highlights, keys   |

### Typography

Inter via `--font-sans`. System font stack fallback.

### Spacing

All sections: `py-24 md:py-32 px-6`. Content: `max-w-5xl mx-auto` (hero: `max-w-4xl`). Dividers: `border-mid-gray/10`.

### Syntax Highlighting

BeforeAfter uses hand-crafted `<span>` elements — three colors (orange keys, light-gray values, mid-gray comments). No Shiki/Prism dependency.

## Components

Each component is self-contained — own data, markup, inline scripts. No shared state, no external JS.

| Component        | Purpose                                          |
| :--------------- | :----------------------------------------------- |
| `Hero`           | Headline, subline, install command with clipboard |
| `Problem`        | Names the pain — skill collision, vague triggers  |
| `HowItWorks`     | Read → score → improve → verify → analyze → compare |
| `BeforeAfter`    | Side-by-side YAML: clearer positive scope         |
| `ScoringLevels`  | Authoring rubric; not a computed CLI level        |
| `EvidenceProfiles` | Profiles, states, and evidence ladder          |
| `Evaluation`    | Observations, baselines, assertions, adapter trust |
| `QuickStart`     | Skill/npm/source usage, bundles, policy, API links |
| `Footer`         | Navigation links, license, copyright              |

## Notes

- Keep the page aligned with the [root README](../README.md) and
  [changelog](../CHANGELOG.md). Merged features may not yet be in npm or release
  tags; current-source commands must say so.
- Portable `specChecks`, optional `checks`, normalized `findings`/`profiles`,
  GEPA proxy fitness, repository analysis, and observed behavioral results are
  different evidence. Do not promise routing or security.
- Source bundles are described in [distribution](../references/distribution.md);
  host installation limits in [portability](../references/portability.md);
  adapter prerequisites in [evaluation](../references/evaluation.md).
- GitHub Releases are the primary distribution channel. The Action executes its
  pinned checkout; compiled CLI and source archives are attached to releases.
  npm is optional and may lag.
- Tailwind v4 uses `@tailwindcss/vite` — not `@astrojs/tailwind`. Theme lives in CSS, not a JS config file.
- External links opened in a new tab use `rel="noopener noreferrer"`.
- Copy-to-clipboard uses `navigator.clipboard` with unique element IDs (avoids collisions between Hero and QuickStart).
