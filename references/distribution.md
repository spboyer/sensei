# Skill Distribution

The [Package Sensei skill workflow](../.github/workflows/package-skill.yml) checks
the distribution contract on pull requests and publishes an Actions artifact
after payload changes reach `main`. The release workflow also attaches compiled
and source artifacts to each GitHub Release. It uses
only `contents: read`; it does not push to another repository, create PRs, or
require a custom secret. GitHub is the primary distribution channel; npm is
optional. In an installed bundle, repository workflow files are intentionally absent;
see the [source workflow](https://github.com/spboyer/sensei/blob/main/.github/workflows/package-skill.yml).

## Bundle Contract

The artifact is named `sensei-skill-<full-source-SHA>` and retained for 30 days:

| File | Contract |
|------|----------|
| `sensei.tar.gz` | Committed files under a single `sensei/` directory |
| `source.json` | Schema version 1, skill name, canonical source URL, full commit SHA/URL, payload paths, archive filename and SHA-256 |
| `SHA256SUMS` | Archive checksum, verifiable with `sha256sum --check SHA256SUMS` |

The explicit payload is root `SKILL.md`, full `references/` and `scripts/`,
`package.json`, `.token-limits.json`, `agent-registry.json`, `README.md`, and
`LICENSE.txt`. The registry remains an empty compatibility descriptor in the bundle.
Files outside the listed payload, including repository workflows, are excluded.
Untracked files are also excluded.
Packaging rejects symlinks/submodules and missing payload paths.
It reads the committed tree, not local edits. To create a bundle locally:

```bash
node --test scripts/package-skill.test.mjs
node scripts/package-skill.mjs /tmp/sensei-bundle
```

The output directory must not already exist. These are **source bundles**, not
ready-built CLI installations. After extraction, `npm ci --prefix scripts`
installs the locked tooling dependencies; `npm run build` produces the compiled
CLI. Optional GEPA dependencies and LLM credentials must be provisioned separately.
Packaging checks the payload and checksum, not CLI behavior or frontmatter quality.
The checksum and provenance are not a signed attestation; obtain them from a
trusted source run and check the commit before installing.

## GitHub Release Assets

Each release includes:

| File | Purpose |
|---|---|
| `spboyer-sensei-<version>.tgz` | Compiled npm-format CLI/library package; install directly from its release URL |
| `sensei.tar.gz` | Commit-pinned skill source bundle |
| `source.json` | Source repository, commit, payload, and source archive digest |
| `SHA256SUMS` | Source archive checksum |
| `RELEASE-SHA256SUMS` | Checksums for the compiled package and release metadata |

Install the CLI without npm registry publication:

```bash
npm install --global \
  https://github.com/spboyer/sensei/releases/download/v1.6.4/spboyer-sensei-1.6.4.tgz
```

By default, the composite Action does not download the npm package. The pinned
Action ref selects the code; the Action restores `scripts/package-lock.json`
and runs the checked-out CLI source. An explicitly supplied deprecated
`package-version` continues to use npm for compatibility.

## Pull-based Dotfiles Integration

`spboyer/agent-dotfiles` can continue fetching this **public** repository without
a source-read credential. Its biweekly workflow should resolve `main` to an exact
commit, import the payload above, record that SHA and file checksums, and propose
a reviewable PR. It does not depend on these Actions artifacts: artifact downloads
require suitable GitHub authentication and expire with retention. A successful
source bundle run does not mean downstream changes have been reviewed or merged.

If a source becomes private, its reader needs an authorized credential scoped to
that source repository with **Contents: read**. A private target's own workflow
uses its own `GITHUB_TOKEN` with **Contents: write** and **Pull requests: write**
to open update PRs, subject to repository/organization policy allowing Actions to
create PRs. Sensei's `GITHUB_TOKEN` cannot access private `agent-dotfiles`.
No cross-repository dispatch or credential is configured here.
