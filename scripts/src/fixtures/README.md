# Upstream Agent Skills parity corpus

`agentskills-validator.json` captures `skills_ref.validator.validate(skill_dir)`
from `skills-ref/src/skills_ref/validator.py` in
[agentskills/agentskills at `83021e2be457a9b6679148719c1f6074f0ad975e`](https://github.com/agentskills/agentskills/tree/83021e2be457a9b6679148719c1f6074f0ad975e).
Each case keeps the raw `SKILL.md` text and its directory name, so both
validators see the same YAML and can check the directory name.

To regenerate, run from the repository root with Git, `uv`, Python 3.11+,
and network access:

```sh
uv run scripts/regenerate-parity.py
git diff -- scripts/src/fixtures/agentskills-validator.json
npm --prefix scripts test -- canonical-parity.test.ts
```

The generator runs upstream on every case in a temporary checkout, recording
whether the validator returned any errors. Normal Vitest runs only read the
committed fixture; they do not fetch upstream or require Python.

The comparison uses only Sensei's portable `specChecks`, not advisory or host
findings. Two cases assert known differences explicitly:

- `numeric-description`: upstream's unschematized StrictYAML reads `123` as a
  string, while Sensei reads it as a number and reports a required-field type
  warning.
- `unicode-name`: upstream accepts lowercase Unicode alphanumerics, while
  Sensei's portable name check accepts only ASCII letters and digits.
