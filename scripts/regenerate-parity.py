# /// script
# requires-python = ">=3.11"
# dependencies = ["strictyaml==1.7.3", "python-dateutil==2.9.0.post0", "six==1.17.0"]
# ///
"""Capture outcomes from the pinned upstream Agent Skills directory validator."""

import json
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

SOURCE = "https://github.com/agentskills/agentskills"
COMMIT = "83021e2be457a9b6679148719c1f6074f0ad975e"
VALIDATOR = "skills-ref/src/skills_ref/validator.py"
DEFAULT_NAME = "sample-skill"
NAME = f"name: {DEFAULT_NAME}\n"
DESCRIPTION = "description: A sample skill.\n"
CASES = [
    ("minimal-portable", DEFAULT_NAME, NAME + DESCRIPTION),
    ("unknown-top-level-field", DEFAULT_NAME, NAME + DESCRIPTION + "model: host-specific\n"),
    ("consecutive-hyphens", "sample--skill", "name: sample--skill\n" + DESCRIPTION),
    ("missing-name", DEFAULT_NAME, DESCRIPTION),
    ("missing-description", DEFAULT_NAME, NAME),
    ("name-sequence", DEFAULT_NAME, "name:\n  - sample-skill\n" + DESCRIPTION),
    ("description-mapping", DEFAULT_NAME, NAME + "description:\n  summary: text\n"),
    ("numeric-description", DEFAULT_NAME, NAME + "description: 123\n"),
    ("empty-description", DEFAULT_NAME, NAME + "description: ''\n"),
    ("name-with-digits", "sample-42", "name: sample-42\n" + DESCRIPTION),
    ("unicode-name", "caf\u00e9", 'name: "caf\\u00e9"\n' + DESCRIPTION),
    ("uppercase-name", "Sample-skill", "name: Sample-skill\n" + DESCRIPTION),
    ("underscore-name", "sample_skill", "name: sample_skill\n" + DESCRIPTION),
    ("leading-hyphen", "-sample-skill", "name: -sample-skill\n" + DESCRIPTION),
    ("directory-mismatch", "other-skill", NAME + DESCRIPTION),
    ("description-at-limit", DEFAULT_NAME, NAME + f"description: {'x' * 1024}\n"),
    ("description-over-limit", DEFAULT_NAME, NAME + f"description: {'x' * 1025}\n"),
    ("quoted-scalars", DEFAULT_NAME, "name: 'sample-skill'\ndescription: \"123: quoted # text\"\n"),
    ("literal-description", DEFAULT_NAME, NAME + "description: |-\n  First line.\n  Second line.\n"),
    ("folded-description", DEFAULT_NAME, NAME + "description: >-\n  First line.\n  Second line.\n"),
]


def main():
    fixture = {"source": SOURCE, "commit": COMMIT, "validator": VALIDATOR, "cases": []}
    with TemporaryDirectory(prefix="sensei-parity-") as scratch:
        upstream = Path(scratch) / "upstream"
        upstream.mkdir()
        subprocess.run(["git", "init", "--quiet", upstream], check=True)
        git = ["git", "-C", upstream]
        subprocess.run([*git, "fetch", "--quiet", "--depth=1", SOURCE, COMMIT], check=True)
        subprocess.run([*git, "checkout", "--quiet", "--detach", COMMIT], check=True)
        sys.path.insert(0, str((upstream / VALIDATOR).parent.parent))
        from skills_ref.validator import validate

        for case_id, directory, frontmatter in CASES:
            skill_dir = Path(scratch) / case_id / directory
            skill_dir.mkdir(parents=True)
            content = f"---\n{frontmatter}---\n"
            (skill_dir / "SKILL.md").write_text(content, encoding="utf-8", newline="\n")
            fixture["cases"].append({
                "id": case_id,
                "directory": directory,
                "content": content,
                "valid": not validate(skill_dir),
            })

    output = Path(__file__).resolve().parent / "src" / "fixtures" / "agentskills-validator.json"
    output.write_text(json.dumps(fixture, indent=2) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
