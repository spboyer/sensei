# Skill Distribution

GitHub is the primary distribution channel; npm is optional. The primary Copilot
CLI install is a plugin from this repository's GitHub marketplace. It carries the
skill and references only; the `sensei` engine is a separate, verified GitHub
Release install.

## Copilot CLI Plugin

Register this repository as a marketplace, then install the plugin from it:

```bash
copilot plugin marketplace add spboyer/sensei
copilot plugin install sensei@sensei
```

Confirm discovery with `copilot plugin list` and `copilot skill list`, then ask
Copilot to "run sensei on my-skill-name". To remove the plugin:

```bash
copilot plugin uninstall sensei@sensei
```

Unregistering the marketplace is separate and optional; after uninstalling the
plugin, run `copilot plugin marketplace remove sensei`. Updates and other lifecycle
commands are in the
[Copilot CLI plugin reference](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-plugin-reference).

Installing the plugin needs neither Node.js nor npm and never installs the
engine. CLI-backed steps (`sensei score`, `analyze`, `check`) need the separately
installed `sensei` executable on `PATH`. If `command -v sensei` (PowerShell:
`Get-Command sensei`) finds nothing, stop those steps and install the engine
below; do not substitute `npx` or a Sensei checkout.

**Duplicate skills:** Copilot resolves skills by `name`, first found wins. A
personal or project skill named `sensei` (a Git checkout in `~/.copilot/skills`
or `.github/skills`, or an `npx skills add` copy) can shadow the plugin's copy,
which is then silently ignored. `copilot skill list --json` reports each skill's
`source` and `path`. Sensei never deletes or overwrites those files; remove or
rename the other copy yourself if you want the plugin's.

## Install the Sensei Engine

Real `score`, `analyze`, and `check` runs need Node.js (22.x from 22.12.0, 24.x,
or 26.0.0+) and the compiled CLI from a versioned GitHub Release. Download the
package and `RELEASE-SHA256SUMS`, verify, then install the local file:

```bash
base=https://github.com/spboyer/sensei/releases/download/v1.6.4
curl -fsSLO "$base/spboyer-sensei-1.6.4.tgz"
curl -fsSLO "$base/RELEASE-SHA256SUMS"
grep ' spboyer-sensei-1.6.4.tgz$' RELEASE-SHA256SUMS | sha256sum --check &&
  npm install --global ./spboyer-sensei-1.6.4.tgz
```

```powershell
$base = 'https://github.com/spboyer/sensei/releases/download/v1.6.4'
Invoke-WebRequest "$base/spboyer-sensei-1.6.4.tgz" -OutFile spboyer-sensei-1.6.4.tgz
Invoke-WebRequest "$base/RELEASE-SHA256SUMS" -OutFile RELEASE-SHA256SUMS
$expected = ((Select-String -Path RELEASE-SHA256SUMS -Pattern 'spboyer-sensei-1\.6\.4\.tgz$').Line -split '\s+')[0]
if ((Get-FileHash spboyer-sensei-1.6.4.tgz -Algorithm SHA256).Hash -eq $expected) { npm install --global .\spboyer-sensei-1.6.4.tgz } else { Write-Error 'Checksum mismatch; not installing.' }
```

Here npm only installs the downloaded tarball; this is not an npm registry
install of Sensei, though npm may still resolve its dependencies from your
registry. The checksum is an integrity check from the same release, not a signed
attestation. For another release, change the tag and version. The one-line URL
form without a checksum check is under [GitHub Release Assets](#github-release-assets).

## Source Bundles

The [Package Sensei skill workflow](https://github.com/spboyer/sensei/blob/main/.github/workflows/package-skill.yml) checks
the distribution contract on pull requests and publishes an Actions artifact
after payload changes reach `main`. The release workflow also attaches compiled
and source artifacts to each GitHub Release. It uses
only `contents: read`; it does not push to another repository, create PRs, or
require a custom secret. In an installed bundle, repository workflow files are
intentionally absent;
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

Install the CLI without npm registry publication. This one-line form skips the
checksum check described in [Install the Sensei Engine](#install-the-sensei-engine):

```bash
npm install --global \
  https://github.com/spboyer/sensei/releases/download/v1.6.4/spboyer-sensei-1.6.4.tgz
```

By default, the composite Action does not download the npm package. The pinned
Action ref selects the code; the Action restores `scripts/package-lock.json`
and runs the checked-out CLI source. An explicitly supplied deprecated
`package-version` continues to use npm for compatibility.

## Plugin Packaging

The plugin is generated, not hand-written. Root `SKILL.md` and the explicitly
listed `references/` files are the authoring inputs. After editing them, run
`node scripts/generate-copilot-plugin.mjs` to regenerate the committed plugin and
`node scripts/generate-copilot-plugin.mjs --check` to verify it. Never hand-edit
the generated plugin directory. This guide is also an input: the generator
rewrites its known repository-only links, and new local resources need an allowlist
update.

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
