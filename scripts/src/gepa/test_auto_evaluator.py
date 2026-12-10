import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


EVALUATOR = Path(__file__).resolve().with_name("auto_evaluator.py")
MISSING_USE_FOR = "Missing 'USE FOR:' pattern (best in frontmatter description)"
NEGATIVE_BOUNDARY = "Has 'DO NOT USE FOR:' — safe for small skill sets, risky for 10+ skills"


class RoutingScoreTests(unittest.TestCase):
    def score(self, description, body="Summarize the supplied notes."):
        with tempfile.TemporaryDirectory(dir=EVALUATOR.parent) as directory:
            root = Path(directory)
            skills = root / "skills"
            tests = root / "tests"
            skill = skills / "meeting-notes"
            skill.mkdir(parents=True)
            tests.mkdir()
            (skill / "SKILL.md").write_text(
                f'---\nname: meeting-notes\ndescription: "{description}"\n---\n\n{body}\n',
                encoding="utf-8",
            )
            result = subprocess.run(
                [sys.executable, "-X", "utf8", str(EVALUATOR), "score", "--skill", skill.name,
                 "--skills-dir", str(skills), "--tests-dir", str(tests), "--json"],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            return json.loads(result.stdout)

    def test_negative_boundary_alone_does_not_count_as_positive(self):
        for location, description, body in (
            ("description", "Analyze notes. DO NOT USE FOR: sending messages.", "Summarize notes."),
            ("body", "Analyze notes.", "DO NOT USE FOR: sending messages."),
        ):
            with self.subTest(location=location):
                result = self.score(description, body)
                self.assertEqual(result["quality_detail"]["has_use_for"], 0.0)
                self.assertIn(MISSING_USE_FOR, result["quality_feedback"])
                self.assertEqual(result["quality_detail"]["has_when"], 0.0)
                if location == "body":
                    self.assertIn(NEGATIVE_BOUNDARY, result["quality_feedback"])

    def test_positive_trigger_alone_counts(self):
        result = self.score("Analyze notes. USE FOR: summarizing meetings.")
        self.assertEqual(result["quality_detail"]["has_use_for"], 1.0)
        self.assertNotIn(MISSING_USE_FOR, result["quality_feedback"])

    def test_negated_trigger_variants_do_not_count(self):
        for variant, description, body in (
            ("multiple spaces", "Analyze notes. DO  NOT  USE FOR: sending messages.", "Summarize notes."),
            ("newline after not", "Analyze notes.", "DO NOT\nUSE FOR: sending messages."),
            ("straight apostrophe", "Analyze notes. DON'T USE FOR: sending messages.", "Summarize notes."),
            ("curly apostrophe", "Analyze notes. DON’T USE FOR: sending messages.", "Summarize notes."),
            ("no apostrophe", "Analyze notes. DONT USE FOR: sending messages.", "Summarize notes."),
            ("space before colon", "Analyze notes. DO NOT USE FOR : sending messages.", "Summarize notes."),
        ):
            with self.subTest(variant=variant):
                result = self.score(description, body)
                self.assertEqual(result["quality_detail"]["has_use_for"], 0.0)
                self.assertIn(MISSING_USE_FOR, result["quality_feedback"])

    def test_reuse_for_does_not_count(self):
        result = self.score("Analyze notes. REUSE FOR: summarizing meetings.")
        self.assertEqual(result["quality_detail"]["has_use_for"], 0.0)
        self.assertIn(MISSING_USE_FOR, result["quality_feedback"])

    def test_use_for_does_not_span_description_and_body(self):
        result = self.score("Analyze notes before USE", "FOR : x")
        self.assertEqual(result["quality_detail"]["has_use_for"], 0.0)
        self.assertIn(MISSING_USE_FOR, result["quality_feedback"])

    def test_positive_trigger_accepts_flexible_whitespace(self):
        result = self.score("Analyze notes.", "Use\nFor : summarizing meetings.")
        self.assertEqual(result["quality_detail"]["has_use_for"], 1.0)
        self.assertNotIn(MISSING_USE_FOR, result["quality_feedback"])

    def test_description_positive_and_negative_clauses_count_in_either_order(self):
        positive = "Use For: summarizing meetings."
        negative = "DO NOT USE FOR: sending messages."
        for first, second in ((positive, negative), (negative, positive)):
            with self.subTest(first=first):
                result = self.score(f"Analyze notes. {first} {second}")
                self.assertEqual(result["quality_detail"]["has_use_for"], 1.0)
                self.assertNotIn(MISSING_USE_FOR, result["quality_feedback"])

    def test_positive_and_negative_clauses_count_in_either_order(self):
        positive = "Use For: summarizing meetings."
        negative = "DO NOT USE FOR: sending messages."
        for first, second in ((positive, negative), (negative, positive)):
            with self.subTest(first=first):
                result = self.score("Analyze notes. WHEN: given meeting notes.", f"{first} {second}")
                self.assertEqual(result["quality_detail"]["has_use_for"], 1.0)
                self.assertNotIn(MISSING_USE_FOR, result["quality_feedback"])
                self.assertEqual(result["quality_detail"]["has_when"], 1.0)
                self.assertIn(NEGATIVE_BOUNDARY, result["quality_feedback"])
