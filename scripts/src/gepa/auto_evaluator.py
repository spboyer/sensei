#!/usr/bin/env python3
"""
GEPA auto-evaluator for sensei.

Discovers a skill's existing test harness at runtime and builds a GEPA-compatible
evaluator. Zero manual configuration — reads triggers.test.ts to extract trigger
prompts and construct the fitness function.

Usage:
    # Score a skill (no optimization, no LLM calls)
    python auto_evaluator.py score --skill azure-deploy --skills-dir skills --tests-dir tests

    # Optimize a skill (requires LLM API)
    python auto_evaluator.py optimize --skill azure-deploy --skills-dir skills --tests-dir tests

    # Score all skills
    python auto_evaluator.py score-all --skills-dir skills --tests-dir tests

    # JSON output
    python auto_evaluator.py score --skill azure-deploy --json
"""

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path


# ── Keyword matching (mirrors trigger-matcher.ts) ──────────────────────────

AZURE_KEYWORDS = [
    "azure", "storage", "cosmos", "sql", "redis", "keyvault", "key vault",
    "function", "app service", "container", "aks", "kubernetes", "bicep",
    "terraform", "deploy", "monitor", "diagnostic", "security", "rbac",
    "identity", "entra", "authentication", "cli", "mcp", "validation",
    "networking", "observability", "foundry", "agent", "model",
]

STOP_WORDS = {
    "the", "and", "for", "with", "this", "that", "from", "have", "has",
    "are", "was", "were", "been", "being", "will", "would", "could",
    "should", "may", "might", "can", "shall", "not", "use", "when",
    "what", "how", "why", "who", "which", "where", "does", "don",
    "your", "its", "our", "their", "these", "those", "some", "any",
    "all", "each", "every", "both", "such", "than", "also", "only",
}


def stem(word: str) -> str:
    """Minimal stemmer for keyword matching."""
    for suffix in ("ation", "ting", "ing", "ies", "ied", "es", "ed", "ly", "s"):
        if word.endswith(suffix) and len(word) - len(suffix) >= 3:
            return word[: -len(suffix)]
    return word


def extract_keywords(skill_name: str, description: str) -> list[str]:
    """Extract keywords from skill name + description."""
    keywords = set()
    for part in skill_name.split("-"):
        if len(part) > 2:
            keywords.add(part.lower())
    desc_lower = description.lower()
    for word in re.split(r"\s+", desc_lower):
        clean = re.sub(r"[^a-z0-9-]", "", word)
        if clean == "ai" or len(clean) > 3:
            if clean not in STOP_WORDS:
                keywords.add(clean)
    for kw in AZURE_KEYWORDS:
        if kw in desc_lower:
            keywords.add(kw)
    return sorted(keywords)


def check_trigger(prompt: str, keywords: list[str]) -> tuple[bool, list[str], float]:
    """Check if a prompt triggers based on keyword matching with stemming."""
    prompt_lower = prompt.lower()
    matched = []
    for kw in keywords:
        kw_stem = stem(kw)
        if kw in prompt_lower or kw_stem in prompt_lower:
            matched.append(kw)
            continue
        for word in re.split(r"\s+", prompt_lower):
            clean = re.sub(r"[^a-z0-9-]", "", word)
            if clean and stem(clean) == kw_stem:
                matched.append(kw)
                break
    confidence = len(matched) / max(len(keywords), 1)
    triggered = len(matched) >= 2 or confidence >= 0.2
    return triggered, matched, confidence


# ── Test harness discovery ─────────────────────────────────────────────────

_QUOTES = "\"'`"
_ESCAPES = {"n": "\n", "r": "\r", "t": "\t"}
# A "/" after these characters or keywords starts a regex literal rather than a division.
_REGEX_PRECEDERS = set("(,=:[!&|?{};+-*%<>~^")
_REGEX_KEYWORDS = {
    "return", "typeof", "case", "do", "else", "in", "of", "void", "yield", "await", "delete", "new", "throw",
}
# A ")" closing one of these heads is followed by a statement, so "/" there starts a regex.
_CONTROL_KEYWORDS = {"if", "while", "for", "with"}


def _read_string(content: str, start: int) -> tuple[str, int]:
    """Read the string literal opening at ``start``; return (value, end)."""
    quote = content[start]
    chars = []
    i = start + 1
    while i < len(content):
        ch = content[i]
        if ch == "\\" and i + 1 < len(content):
            chars.append(_ESCAPES.get(content[i + 1], content[i + 1]))
            i += 2
        elif ch == quote:
            return "".join(chars), i + 1
        else:
            chars.append(ch)
            i += 1
    raise ValueError(f"Unterminated string literal at offset {start}")


def _regex_end(content: str, start: int) -> int | None:
    """Return the end of the regex literal opening at ``start``, or None if it is not one."""
    in_class = False
    i = start + 1
    while i < len(content) and content[i] != "\n":
        ch = content[i]
        if ch == "\\":
            i += 2
            continue
        if ch == "[":
            in_class = True
        elif ch == "]":
            in_class = False
        elif ch == "/" and not in_class:
            i += 1
            while i < len(content) and content[i].isalpha():
                i += 1
            return i
        i += 1
    return None


def _previous_code(code: list[str], start: int) -> tuple[int, str]:
    """Return the index of the last non-space code char before ``start`` and the word ending there."""
    i = start - 1
    while i >= 0 and code[i].isspace():
        i -= 1
    word_end = i + 1
    j = i
    while j >= 0 and (code[j].isalnum() or code[j] in "_$"):
        j -= 1
    return i, "".join(code[j + 1 : word_end])


def _opens_control_head(code: list[str], paren: int) -> bool:
    """Whether the "(" at ``paren`` opens an if/while/for/with head (including ``for await``)."""
    i, word = _previous_code(code, paren)
    before, previous = _previous_code(code, i - len(word) + 1)
    if before >= 0 and code[before] == ".":
        return False
    if word == "await":
        return previous == "for"
    return word in _CONTROL_KEYWORDS


def _starts_regex(code: list[str], start: int, control_closers: set[int]) -> bool:
    i, word = _previous_code(code, start)
    if i < 0 or code[i] in _REGEX_PRECEDERS:
        return True
    if code[i] == ")":
        return i in control_closers
    return word in _REGEX_KEYWORDS


def _lex(content: str) -> tuple[str, dict[int, tuple[str, int]]]:
    """Blank comments, strings, and regex literals in place, keeping offsets.

    Returns (code_only, strings) where ``strings`` maps each string literal's start
    offset to its (value, end). Unterminated strings or block comments raise ValueError.
    """
    code = list(content)
    strings: dict[int, tuple[str, int]] = {}

    def blank(begin: int, end: int) -> None:
        for j in range(begin, end):
            if code[j] not in "\r\n":
                code[j] = " "

    i = 0
    after_literal = False
    paren_heads: list[bool] = []
    control_closers: set[int] = set()
    while i < len(content):
        ch = content[i]
        if ch in _QUOTES:
            value, end = _read_string(content, i)
            strings[i] = (value, end)
            after_literal = True
        elif content.startswith("//", i):
            end = content.find("\n", i)
            end = len(content) if end == -1 else end
        elif content.startswith("/*", i):
            end = content.find("*/", i + 2)
            if end == -1:
                raise ValueError(f"Unterminated block comment at offset {i}")
            end += 2
        elif (
            ch == "/"
            and not after_literal
            and _starts_regex(code, i, control_closers)
            and (end := _regex_end(content, i)) is not None
        ):
            after_literal = True
        else:
            if ch == "(":
                paren_heads.append(_opens_control_head(code, i))
            elif ch == ")" and paren_heads and paren_heads.pop():
                control_closers.add(i)
            if not ch.isspace():
                after_literal = False
            i += 1
            continue
        blank(i, end)
        i = end
    return "".join(code), strings


def parse_trigger_arrays(test_file: Path) -> dict:
    """Parse shouldTrigger/shouldNotTrigger arrays from a triggers.test.ts file.

    A small lexer skips comments, strings, and regex literals, so commented-out
    arrays are ignored and brackets inside prompts do not close the array.
    """
    content = test_file.read_text()
    try:
        code_only, literals = _lex(content)
    except ValueError as exc:
        raise ValueError(f"{exc} in {test_file}") from exc
    result = {"should_trigger": [], "should_not_trigger": []}

    # Match arrays like: shouldTrigger = ["...", "..."] or const shouldTriggerPrompts = [...]
    for var_pattern, key in [
        (r"shouldTrigger(?:Prompts)?(?:\s*:\s*\w+(?:\[\])?)?\s*=\s*\[", "should_trigger"),
        (r"shouldNotTrigger(?:Prompts)?(?:\s*:\s*\w+(?:\[\])?)?\s*=\s*\[", "should_not_trigger"),
    ]:
        match = re.search(var_pattern, code_only, re.IGNORECASE)
        if not match:
            continue
        strings = []
        depth = 1
        i = match.end()
        while i < len(code_only) and depth > 0:
            if i in literals:
                value, i = literals[i]
                strings.append(value)
                continue
            if code_only[i] == "[":
                depth += 1
            elif code_only[i] == "]":
                depth -= 1
            i += 1
        if depth > 0:
            raise ValueError(f"Unterminated {key} array in {test_file}")
        result[key] = list(dict.fromkeys(s for s in strings if s))

    return result


def discover_test_harness(tests_dir: Path, skill_name: str) -> dict:
    """Discover available test files for a skill.

    Returns dict with:
      - has_triggers: bool
      - has_integration: bool
      - has_unit: bool
      - trigger_prompts: {should_trigger: [...], should_not_trigger: [...]}
    """
    skill_test_dir = tests_dir / skill_name
    result = {
        "has_triggers": False,
        "has_integration": False,
        "has_unit": False,
        "trigger_prompts": {"should_trigger": [], "should_not_trigger": []},
    }

    if not skill_test_dir.exists():
        return result

    # Check for test files (search recursively for nested dirs like microsoft-foundry/foundry-agent/)
    for trigger_file in skill_test_dir.rglob("triggers.test.ts"):
        result["has_triggers"] = True
        prompts = parse_trigger_arrays(trigger_file)
        result["trigger_prompts"]["should_trigger"].extend(prompts["should_trigger"])
        result["trigger_prompts"]["should_not_trigger"].extend(prompts["should_not_trigger"])

    for _ in skill_test_dir.rglob("integration.test.ts"):
        result["has_integration"] = True
        break

    for _ in skill_test_dir.rglob("unit.test.ts"):
        result["has_unit"] = True
        break

    return result


# ── Content quality scorer ─────────────────────────────────────────────────

def parse_frontmatter(content: str) -> tuple[dict, str]:
    """Parse YAML frontmatter and return (metadata_dict, body).

    Returns empty dict and full content if no valid frontmatter found.
    """
    if not content.startswith("---"):
        return {}, content

    end_idx = content.find("---", 3)
    if end_idx == -1:
        return {}, content

    fm_text = content[3:end_idx].strip()
    body = content[end_idx + 3:].strip()

    metadata = {}
    for line in fm_text.split("\n"):
        if ":" in line:
            key, _, value = line.partition(":")
            metadata[key.strip()] = value.strip().strip('"').strip("'")

    return metadata, body


def _repo_prefers_short_descriptions(skills_dir: Path | None) -> bool:
    """Detect repo-local short-description policy via .sensei.json at repo root.

    Walks up from skills_dir looking for .sensei.json with
    {"descriptionStyle": "short-trigger"} or
    {"advisoryOverrides": {"minDescriptionLength": false}}.
    Returns False on any error.
    """
    if skills_dir is None:
        return False
    try:
        cur = skills_dir.resolve()
        for parent in [cur, *cur.parents]:
            cfg = parent / ".sensei.json"
            if cfg.exists():
                data = json.loads(cfg.read_text())
                if data.get("descriptionStyle") == "short-trigger":
                    return True
                overrides = data.get("advisoryOverrides") or {}
                if overrides.get("minDescriptionLength") in (False, 0):
                    return True
    except (OSError, ValueError, json.JSONDecodeError):
        return False
    return False


def score_content_quality(
    skill_md_content: str,
    frontmatter: dict | None = None,
    respect_repo_policy: bool = False,
    skills_dir: Path | None = None,
) -> tuple[float, dict]:
    """Score SKILL.md content quality. Pure Python, no LLM calls.

    Returns (score, detail_scores). When respect_repo_policy is True and the
    target repo declares descriptionStyle: short-trigger, the <150-char
    penalty is waived (issue #22).
    """
    scores = {}
    feedback = []
    content_lower = skill_md_content.lower()
    short_ok = respect_repo_policy and _repo_prefers_short_descriptions(skills_dir)

    # Score the frontmatter description if available
    if frontmatter and frontmatter.get("description"):
        desc_text = frontmatter["description"]
    else:
        # Fallback: first non-heading paragraph from body
        lines = skill_md_content.strip().split("\n")
        desc_text = " ".join(l for l in lines[:5] if l.strip() and not l.startswith("#"))
    if 150 <= len(desc_text) <= 1024:
        scores["description_length"] = 1.0
    elif len(desc_text) < 150:
        if short_ok:
            scores["description_length"] = 1.0
            feedback.append("description_length: waived by repo policy (short descriptions preferred)")
        else:
            scores["description_length"] = len(desc_text) / 150
            feedback.append(f"Description too short ({len(desc_text)} chars, need 150+)")
    else:
        scores["description_length"] = min(1.0, 1024 / len(desc_text))
        feedback.append(f"Description too long ({len(desc_text)} chars, max 1024)")

    # Required body sections (execution-focused, not routing)
    for section in ["rule", "step"]:
        if f"## {section}" in content_lower or f"# {section}" in content_lower:
            scores[f"has_{section}s"] = 1.0
        else:
            scores[f"has_{section}s"] = 0.0
            feedback.append(f"Missing '## {section.title()}s' section")

    # Routing patterns — check frontmatter description (where routing belongs)
    desc_lower = (frontmatter or {}).get("description", "").lower() if frontmatter else ""
    combined = desc_lower + " " + content_lower
    has_use_for = any(
        re.search(r"\buse\s+for\s*:", re.sub(r"\b(?:do\s+not|don['’]?t)\s+use\s+for\s*:", " ", text))
        is not None
        for text in (desc_lower, content_lower)
    )
    for pattern, label, present in [
        ("use for:", "has_use_for", has_use_for),
        ("when:", "has_when", "when:" in combined),
    ]:
        if present:
            scores[label] = 1.0
        else:
            scores[label] = 0.0
            feedback.append(f"Missing '{pattern.upper()}' pattern (best in frontmatter description)")

    # DO NOT USE FOR: is contextual — not penalized or required.
    # In multi-skill environments (10+ skills), anti-triggers cause keyword
    # contamination on fast-pattern-matching models. Safe for small skill sets.
    if "do not use for:" in content_lower:
        feedback.append("Has 'DO NOT USE FOR:' — safe for small skill sets, risky for 10+ skills")

    # Bad patterns
    bad = [
        (r"api[_-]?key\s*[:=]", "Contains API key pattern"),
        (r"password\s*[:=]", "Contains password pattern"),
        (r"TODO|FIXME|HACK", "Contains TODO/FIXME markers"),
    ]
    for pat, msg in bad:
        if re.search(pat, skill_md_content, re.IGNORECASE):
            scores["no_bad_patterns"] = 0.0
            feedback.append(msg)
            break
    else:
        scores["no_bad_patterns"] = 1.0

    score = sum(scores.values()) / len(scores) if scores else 0.0
    return score, {"scores": scores, "feedback": feedback}


# ── Composite evaluator builder ────────────────────────────────────────────

def build_evaluator(skill_name: str, tests_dir: Path):
    """Auto-build a GEPA evaluator for a skill from its test harness.

    Returns a callable(candidate, example) -> (score, asi_dict).
    """
    harness = discover_test_harness(tests_dir, skill_name)

    def evaluator(candidate: str, example: dict) -> tuple[float, dict]:
        import gepa.optimize_anything as oa

        scores = {}
        asi = {}

        # 1. Content quality (always, fast)
        frontmatter, body = parse_frontmatter(candidate)
        quality_score, quality_detail = score_content_quality(body, frontmatter)
        scores["quality"] = quality_score
        if quality_detail["feedback"]:
            asi["QualityIssues"] = "\n".join(quality_detail["feedback"])

        # 2. Trigger accuracy (if tests discovered)
        if harness["has_triggers"] and harness["trigger_prompts"]["should_trigger"]:
            # Extract description from candidate for keyword matching
            desc_lines = []
            for line in candidate.split("\n"):
                if line.strip() and not line.startswith("#"):
                    desc_lines.append(line)
                if len(desc_lines) >= 5:
                    break
            desc_text = " ".join(desc_lines)
            keywords = extract_keywords(skill_name, desc_text + " " + candidate[:500])

            correct = 0
            total = 0
            trigger_failures = []

            for prompt in harness["trigger_prompts"]["should_trigger"]:
                triggered, matched, conf = check_trigger(prompt, keywords)
                total += 1
                if triggered:
                    correct += 1
                else:
                    trigger_failures.append(
                        f"FN: '{prompt[:60]}...' (matched: {matched}, conf: {conf:.1%})"
                    )

            for prompt in harness["trigger_prompts"]["should_not_trigger"]:
                triggered, matched, conf = check_trigger(prompt, keywords)
                total += 1
                if not triggered:
                    correct += 1
                else:
                    trigger_failures.append(
                        f"FP: '{prompt[:60]}...' (matched: {matched}, conf: {conf:.1%})"
                    )

            scores["triggers"] = correct / total if total else 1.0
            if trigger_failures:
                asi["TriggerFailures"] = "\n".join(trigger_failures[:5])

        # Aggregate
        final_score = sum(scores.values()) / len(scores) if scores else 0.0

        oa.log(
            f"[{skill_name}] quality={scores.get('quality', 0):.2f} "
            f"triggers={scores.get('triggers', 'N/A')}"
        )

        return final_score, asi

    return evaluator, harness


# ── Score command ──────────────────────────────────────────────────────────

def score_skill(
    skill_name: str,
    skills_dir: Path,
    tests_dir: Path,
    respect_repo_policy: bool = False,
) -> dict:
    """Score a single skill's SKILL.md content quality + trigger accuracy."""
    skill_md = skills_dir / skill_name / "SKILL.md"
    if not skill_md.exists():
        return {"skill": skill_name, "error": f"SKILL.md not found at {skill_md}"}

    content = skill_md.read_text()
    if content.startswith("---") and not re.search(r"^---[ \t]*\r?$", content[3:], re.MULTILINE):
        return {"skill": skill_name, "error": f"Unterminated frontmatter in {skill_md}"}
    frontmatter, body = parse_frontmatter(content)

    try:
        harness = discover_test_harness(tests_dir, skill_name)
    except ValueError as exc:
        return {"skill": skill_name, "error": str(exc)}
    quality_score, quality_detail = score_content_quality(
        body, frontmatter, respect_repo_policy=respect_repo_policy, skills_dir=skills_dir
    )

    should_count = len(harness["trigger_prompts"]["should_trigger"])
    should_not_count = len(harness["trigger_prompts"]["should_not_trigger"])

    result = {
        "skill": skill_name,
        "quality_score": round(quality_score, 2),
        "quality_detail": quality_detail["scores"],
        "quality_feedback": quality_detail["feedback"],
        "has_triggers_test": harness["has_triggers"],
        "has_integration_test": harness["has_integration"],
        "has_unit_test": harness["has_unit"],
        "trigger_prompt_count": should_count + should_not_count,
    }

    # Trigger accuracy if test data available
    if harness["has_triggers"] and harness["trigger_prompts"]["should_trigger"]:
        # Use full content for keyword extraction
        keywords = extract_keywords(skill_name, body[:1000])
        correct = total = 0
        for p in harness["trigger_prompts"]["should_trigger"]:
            t, _, _ = check_trigger(p, keywords)
            total += 1
            correct += int(t)
        for p in harness["trigger_prompts"]["should_not_trigger"]:
            t, _, _ = check_trigger(p, keywords)
            total += 1
            correct += int(not t)
        result["trigger_accuracy"] = round(correct / total, 2) if total else None
    else:
        result["trigger_accuracy"] = None

    return result


# ── Optimize command ───────────────────────────────────────────────────────

def optimize_skill(
    skill_name: str,
    skills_dir: Path,
    tests_dir: Path,
    max_iterations: int = 80,
    model: str = "openai/gpt-4o",
) -> dict:
    """Run GEPA optimize_anything on a skill's SKILL.md body content."""
    import gepa.optimize_anything as oa

    skill_md = skills_dir / skill_name / "SKILL.md"
    if not skill_md.exists():
        return {"skill": skill_name, "error": f"SKILL.md not found at {skill_md}"}

    content = skill_md.read_text()
    frontmatter, body = parse_frontmatter(content)

    # Auto-build evaluator from test harness
    try:
        evaluator, harness = build_evaluator(skill_name, tests_dir)
    except ValueError as exc:
        return {"skill": skill_name, "error": str(exc)}

    # Build dataset from discovered trigger prompts
    dataset = []
    if harness["has_triggers"]:
        for prompt in harness["trigger_prompts"]["should_trigger"]:
            dataset.append({"skill_name": skill_name, "prompt": prompt, "expected": True})
        for prompt in harness["trigger_prompts"]["should_not_trigger"]:
            dataset.append({"skill_name": skill_name, "prompt": prompt, "expected": False})

    if not dataset:
        dataset = [{"skill_name": skill_name, "aspect": "overall"}]

    # Configure LLM via GitHub Models
    try:
        token = subprocess.check_output(["gh", "auth", "token"]).decode().strip()
        # Validate token looks reasonable (not an error message)
        if token and len(token) >= 10 and not token.startswith("ERROR"):
            os.environ.setdefault("OPENAI_API_KEY", token)
            os.environ.setdefault("OPENAI_API_BASE", "https://models.github.ai/inference")
    except (subprocess.CalledProcessError, FileNotFoundError):
        pass  # Let litellm find credentials from env

    proposer_lm = oa.make_litellm_lm(model)

    # Seed with full content so GEPA can optimize frontmatter + body
    seed = content

    result = oa.optimize_anything(
        seed_candidate=seed,
        evaluator=evaluator,
        dataset=dataset,
        objective=(
            f"Optimize the SKILL.md for the '{skill_name}' skill. "
            f"The frontmatter description is used for routing — include WHEN: triggers "
            f"and keep under 1024 chars. "
            f"The body is loaded after routing — focus on execution instructions: "
            f"## Rules (when to use/not use), ## Steps (how to execute), "
            f"## MCP Tools (tool dependencies). "
            f"Do NOT duplicate routing signals in the body."
        ),
        background=(
            f"This is a SKILL.md for GitHub Copilot. The LLM reads the frontmatter "
            f"description to decide which skill to invoke. It competes with ~24 other "
            f"skills for selection. The body is only read after loading, so it should "
            f"contain execution guidance, not routing signals."
        ),
        config=oa.GEPAConfig(
            engine=oa.EngineConfig(max_metric_calls=max_iterations),
            reflection=oa.ReflectionConfig(reflection_lm=proposer_lm),
        ),
    )

    return {
        "skill": skill_name,
        "original": body,
        "optimized": result.best_candidate,
        "best_score": getattr(result, "best_score", None),
    }


# ── CLI ────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(
        description="GEPA auto-evaluator for sensei skill optimization"
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    # score command
    score_p = subparsers.add_parser("score", help="Score a skill's quality")
    score_p.add_argument("--skill", required=True)
    score_p.add_argument("--skills-dir", default="skills")
    score_p.add_argument("--tests-dir", default="tests")
    score_p.add_argument("--json", action="store_true")
    score_p.add_argument(
        "--respect-repo-policy",
        action="store_true",
        help="Honor .sensei.json descriptionStyle:short-trigger (issue #22)",
    )

    # score-all command
    all_p = subparsers.add_parser("score-all", help="Score all skills")
    all_p.add_argument("--skills-dir", default="skills")
    all_p.add_argument("--tests-dir", default="tests")
    all_p.add_argument("--json", action="store_true")
    all_p.add_argument("--sort", choices=["score", "name"], default="score")
    all_p.add_argument(
        "--respect-repo-policy",
        action="store_true",
        help="Honor .sensei.json descriptionStyle:short-trigger (issue #22)",
    )

    # optimize command
    opt_p = subparsers.add_parser("optimize", help="Optimize a skill with GEPA")
    opt_p.add_argument("--skill", required=True)
    opt_p.add_argument("--skills-dir", default="skills")
    opt_p.add_argument("--tests-dir", default="tests")
    opt_p.add_argument("--iterations", type=int, default=80)
    opt_p.add_argument("--model", default="openai/gpt-4o")
    opt_p.add_argument("--json", action="store_true")

    args = parser.parse_args()
    skills_dir = Path(args.skills_dir)
    tests_dir = Path(args.tests_dir)
    has_errors = False

    # Validate skills directory exists
    if not skills_dir.exists():
        print(f"Error: skills directory '{skills_dir}' not found", file=sys.stderr)
        sys.exit(1)

    if args.command == "score":
        result = score_skill(
            args.skill, skills_dir, tests_dir,
            respect_repo_policy=getattr(args, "respect_repo_policy", False),
        )
        if "error" in result:
            has_errors = True
        if args.json:
            print(json.dumps(result, indent=2))
        else:
            _print_score(result)

    elif args.command == "score-all":
        skills = sorted(
            d.name for d in skills_dir.iterdir() if d.is_dir() and not d.name.startswith(".")
        )
        if not skills:
            print(f"Error: no skill directories found in '{skills_dir}'", file=sys.stderr)
            sys.exit(1)
        results = [
            score_skill(
                s, skills_dir, tests_dir,
                respect_repo_policy=getattr(args, "respect_repo_policy", False),
            )
            for s in skills
        ]
        if args.sort == "score":
            results.sort(key=lambda r: r.get("quality_score", 0))
        if any("error" in r for r in results):
            has_errors = True
        if args.json:
            print(json.dumps(results, indent=2))
        else:
            _print_score_table(results)

    elif args.command == "optimize":
        result = optimize_skill(
            args.skill, skills_dir, tests_dir, args.iterations, args.model
        )
        if "error" in result:
            has_errors = True
        if args.json:
            print(json.dumps(result, indent=2, default=str))
        else:
            if "error" in result:
                print(f"Error: {result['error']}")
            else:
                print(f"✓ Optimized {args.skill}")
                print(f"  Score: {result.get('best_score', 'N/A')}")
                print(f"  Original length: {len(result['original'])} chars")
                print(f"  Optimized length: {len(result['optimized'])} chars")
                print(f"\n--- Optimized content (first 500 chars) ---")
                print(result["optimized"][:500])

    if has_errors:
        sys.exit(1)


def _print_score(result: dict):
    """Pretty-print a single skill score."""
    if "error" in result:
        print(f"⚠ {result['skill']}: {result['error']}")
        return
    q = result["quality_score"]
    t = result.get("trigger_accuracy")
    icon = "✓" if q >= 0.8 else "✗"
    print(f"\n  {icon} {result['skill']}")
    print(f"    Quality:  {q:.2f}")
    if t is not None:
        print(f"    Triggers: {t:.2f}")
    print(f"    Tests:    {'T' if result['has_triggers_test'] else '-'}"
          f"{'I' if result['has_integration_test'] else '-'}"
          f"{'U' if result['has_unit_test'] else '-'}")
    if result["quality_feedback"]:
        for fb in result["quality_feedback"]:
            print(f"    ⚠ {fb}")


def _print_score_table(results: list[dict]):
    """Pretty-print score table for all skills."""
    print(f"\n{'Skill':<30} {'Quality':>8} {'Triggers':>9} {'Tests':>6}")
    print("─" * 56)
    for r in results:
        if "error" in r:
            print(f"{r['skill']:<30} {'ERROR':>8}")
            continue
        q = r["quality_score"]
        t = r.get("trigger_accuracy")
        tests = (
            f"{'T' if r['has_triggers_test'] else '-'}"
            f"{'I' if r['has_integration_test'] else '-'}"
            f"{'U' if r['has_unit_test'] else '-'}"
        )
        icon = "✓" if q >= 0.8 else "✗"
        t_str = f"{t:.2f}" if t is not None else "N/A"
        print(f"{icon} {r['skill']:<28} {q:>8.2f} {t_str:>9} {tests:>6}")

    passing = sum(1 for r in results if r.get("quality_score", 0) >= 0.8)
    print(f"\n  {passing}/{len(results)} skills at quality >= 0.80")


if __name__ == "__main__":
    main()
