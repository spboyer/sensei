import importlib.util
import json
import subprocess
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest import mock


EVALUATOR = Path(__file__).resolve().with_name("auto_evaluator.py")
MISSING_USE_FOR = "Missing 'USE FOR:' pattern (best in frontmatter description)"
NEGATIVE_BOUNDARY = "Has 'DO NOT USE FOR:' — safe for small skill sets, risky for 10+ skills"

COMPLIANT_DESCRIPTION = (
    "Extract line items, totals, and vendor details from scanned invoice documents. "
    "USE FOR: reading invoice totals, extracting vendor names, parsing invoice line items. "
    "WHEN: given invoice files."
)
COMPLIANT_BODY = "## Rules\nRead invoices.\n\n## Steps\nExtract totals."
TRIGGERS_TS = """import { describe } from 'vitest';
const shouldTriggerPrompts: string[] = [
  "extract totals from this invoice",
  // "commented out prompt",
  'summarize my week',
  "extract totals from this invoice",
];
const shouldNotTrigger = [
  /* "block comment prompt", */
  `bake a cake`,
];
"""


def load_evaluator():
    spec = importlib.util.spec_from_file_location("gepa_auto_evaluator_under_test", EVALUATOR)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


ae = load_evaluator()


def write_skill(skills, name, description=COMPLIANT_DESCRIPTION, body=COMPLIANT_BODY):
    skill = skills / name
    skill.mkdir(parents=True)
    (skill / "SKILL.md").write_text(
        f'---\nname: {name}\ndescription: "{description}"\n---\n\n{body}\n', encoding="utf-8"
    )
    return skill


def run_cli(*args):
    return subprocess.run(
        [sys.executable, "-B", "-X", "utf8", str(EVALUATOR), *map(str, args)],
        capture_output=True,
        text=True,
        check=False,
    )


class FixtureTestCase(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory(dir=EVALUATOR.parent)
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.skills = self.root / "skills"
        self.tests = self.root / "tests"
        self.skills.mkdir()
        self.tests.mkdir()


class OptionalDependencyTests(unittest.TestCase):
    def test_scorer_imports_and_scores_without_gepa(self):
        script = (
            "import importlib.util, sys\n"
            "sys.modules['gepa'] = None\n"
            f"spec = importlib.util.spec_from_file_location('scorer', {str(EVALUATOR)!r})\n"
            "module = importlib.util.module_from_spec(spec)\n"
            "spec.loader.exec_module(module)\n"
            "score, _ = module.score_content_quality('## Rules\\n## Steps', {'description': 'x'})\n"
            "print(round(score, 4))\n"
        )
        result = subprocess.run(
            [sys.executable, "-B", "-c", script], capture_output=True, text=True, check=False
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.strip(), str(round((1 / 150 + 1 + 1 + 0 + 0 + 1) / 6, 4)))


class FrontmatterTests(unittest.TestCase):
    def test_extracts_quoted_values_and_strips_body(self):
        metadata, body = ae.parse_frontmatter(
            "---\nname: notes\ndescription: \"Summarize: notes\"\nlicense: 'MIT'\n---\n\n# Body\n"
        )
        self.assertEqual(metadata, {"name": "notes", "description": "Summarize: notes", "license": "MIT"})
        self.assertEqual(body, "# Body")

    def test_missing_or_unterminated_frontmatter_returns_original_content(self):
        for content in ("# No frontmatter\n", "---\nname: notes\n\nbody\n"):
            with self.subTest(content=content):
                self.assertEqual(ae.parse_frontmatter(content), ({}, content))


class TriggerDiscoveryTests(FixtureTestCase):
    def test_parses_typed_arrays_quotes_comments_and_duplicates(self):
        path = self.root / "triggers.test.ts"
        path.write_text(TRIGGERS_TS, encoding="utf-8")
        self.assertEqual(
            ae.parse_trigger_arrays(path),
            {
                "should_trigger": ["extract totals from this invoice", "summarize my week"],
                "should_not_trigger": ["bake a cake"],
            },
        )

    def test_keeps_apostrophes_inside_double_quoted_prompts(self):
        path = self.root / "triggers.test.ts"
        path.write_text('const shouldTrigger = ["don\'t lose the totals"];\n', encoding="utf-8")
        self.assertEqual(ae.parse_trigger_arrays(path)["should_trigger"], ["don't lose the totals"])

    def test_brackets_inside_prompts_do_not_close_the_array(self):
        path = self.root / "triggers.test.ts"
        path.write_text(
            'const shouldTrigger = [\n  "read items[0] totals",\n  \'close ] early\',\n'
            '  `open [ bracket`,\n  "last prompt",\n];\n',
            encoding="utf-8",
        )
        self.assertEqual(
            ae.parse_trigger_arrays(path)["should_trigger"],
            ["read items[0] totals", "close ] early", "open [ bracket", "last prompt"],
        )

    def test_commented_out_declarations_are_ignored(self):
        path = self.root / "triggers.test.ts"
        path.write_text(
            '/* const shouldTrigger = ["stale block prompt"]; */\n'
            '// const shouldNotTrigger = ["stale line prompt"];\n'
            'const label = "shouldTrigger = [not code]";\n'
            'const shouldTrigger = ["live prompt"];\n'
            'const shouldNotTrigger = ["live negative"];\n',
            encoding="utf-8",
        )
        self.assertEqual(
            ae.parse_trigger_arrays(path),
            {"should_trigger": ["live prompt"], "should_not_trigger": ["live negative"]},
        )

    def test_comment_markers_and_quotes_inside_prompts_are_text(self):
        path = self.root / "triggers.test.ts"
        path.write_text(
            'const shouldTrigger = [\n  "fetch https://example.com/invoice",\n'
            '  "say \'hello\' /* twice */",\n  \'it\\\'s escaped\',\n];\n',
            encoding="utf-8",
        )
        self.assertEqual(
            ae.parse_trigger_arrays(path)["should_trigger"],
            ["fetch https://example.com/invoice", "say 'hello' /* twice */", "it's escaped"],
        )

    def test_regex_literals_do_not_hide_declarations(self):
        path = self.root / "triggers.test.ts"
        for line in (
            'const quote = /"[\\]]/g;',
            'if (ok) /"/.test(x);',
            "while (more) /'/.exec(x);",
            "for (;;) /`/.test(x);",
            'for await (const item of items) /"/.test(item);',
            'function fail() { throw /"/; }',
            'const ratio = width / 2; const slash = "/";',
            'const mean = (a + b) / 2; const slash = "/";',
            'const first = items.with(0, x) / 2; const slash = "/";',
        ):
            with self.subTest(line=line):
                path.write_text(f'{line}\nconst shouldTrigger = ["live prompt"];\n', encoding="utf-8")
                self.assertEqual(ae.parse_trigger_arrays(path)["should_trigger"], ["live prompt"])

    def test_unterminated_string_or_comment_is_an_error(self):
        path = self.root / "triggers.test.ts"
        for content, message in (
            ('const shouldTrigger = ["never closed];\n', "Unterminated string literal"),
            ('/* never closed\nconst shouldTrigger = ["hidden"];\n', "Unterminated block comment"),
        ):
            with self.subTest(message=message):
                path.write_text(content, encoding="utf-8")
                with self.assertRaisesRegex(ValueError, message):
                    ae.parse_trigger_arrays(path)

    def test_unterminated_array_is_an_error(self):
        path = self.root / "triggers.test.ts"
        path.write_text("const shouldTrigger = ['extract totals',\n", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "Unterminated should_trigger array"):
            ae.parse_trigger_arrays(path)

    def test_discovers_nested_test_files(self):
        nested = self.tests / "invoice-parser" / "nested"
        nested.mkdir(parents=True)
        (self.tests / "invoice-parser" / "triggers.test.ts").write_text(
            'const shouldTrigger = ["first prompt"];\n', encoding="utf-8"
        )
        (nested / "triggers.test.ts").write_text(
            'const shouldTrigger = ["second prompt"];\nconst shouldNotTrigger = ["negative"];\n',
            encoding="utf-8",
        )
        (nested / "integration.test.ts").write_text("", encoding="utf-8")
        harness = ae.discover_test_harness(self.tests, "invoice-parser")
        self.assertTrue(harness["has_triggers"])
        self.assertTrue(harness["has_integration"])
        self.assertFalse(harness["has_unit"])
        self.assertEqual(
            sorted(harness["trigger_prompts"]["should_trigger"]), ["first prompt", "second prompt"]
        )
        self.assertEqual(harness["trigger_prompts"]["should_not_trigger"], ["negative"])

    def test_missing_skill_test_directory_reports_no_tests(self):
        harness = ae.discover_test_harness(self.tests, "absent")
        self.assertFalse(harness["has_triggers"] or harness["has_integration"] or harness["has_unit"])
        self.assertEqual(harness["trigger_prompts"], {"should_trigger": [], "should_not_trigger": []})


class ComponentScoreTests(FixtureTestCase):
    def test_compliant_skill_scores_every_component(self):
        score, detail = ae.score_content_quality(COMPLIANT_BODY, {"description": COMPLIANT_DESCRIPTION})
        self.assertEqual(score, 1.0)
        self.assertEqual(set(detail["scores"].values()), {1.0})
        self.assertEqual(
            sorted(detail["scores"]),
            ["description_length", "has_rules", "has_steps", "has_use_for", "has_when", "no_bad_patterns"],
        )
        self.assertEqual(detail["feedback"], [])

    def test_description_length_is_proportional_outside_bounds(self):
        for description, expected in (("x" * 75, 0.5), ("x" * 2048, 0.5)):
            with self.subTest(length=len(description)):
                _, detail = ae.score_content_quality(COMPLIANT_BODY, {"description": description})
                self.assertEqual(detail["scores"]["description_length"], expected)

    def test_bad_pattern_zeroes_its_component(self):
        score, detail = ae.score_content_quality(
            COMPLIANT_BODY + "\nTODO: finish", {"description": COMPLIANT_DESCRIPTION}
        )
        self.assertEqual(detail["scores"]["no_bad_patterns"], 0.0)
        self.assertIn("Contains TODO/FIXME markers", detail["feedback"])
        self.assertAlmostEqual(score, 5 / 6)

    def test_short_description_policy_is_opt_in(self):
        (self.root / ".sensei.json").write_text('{"descriptionStyle": "short-trigger"}', encoding="utf-8")
        frontmatter = {"description": "x" * 75}
        _, default = ae.score_content_quality(COMPLIANT_BODY, frontmatter, skills_dir=self.skills)
        _, waived = ae.score_content_quality(
            COMPLIANT_BODY, frontmatter, respect_repo_policy=True, skills_dir=self.skills
        )
        self.assertEqual(default["scores"]["description_length"], 0.5)
        self.assertEqual(waived["scores"]["description_length"], 1.0)

    def test_trigger_matching_uses_stems_and_threshold(self):
        keywords = ae.extract_keywords("invoice-parser", "Extract totals from documents.")
        self.assertEqual(keywords, ["documents", "extract", "invoice", "parser", "totals"])
        triggered, matched, confidence = ae.check_trigger("Extracting invoice totals", keywords)
        self.assertTrue(triggered)
        self.assertEqual(matched, ["extract", "invoice", "totals"])
        self.assertAlmostEqual(confidence, 0.6)
        self.assertEqual(ae.check_trigger("bake a cake", keywords), (False, [], 0.0))


class AggregateFitnessTests(FixtureTestCase):
    def test_evaluator_averages_quality_and_trigger_accuracy(self):
        harness_dir = self.tests / "invoice-parser"
        harness_dir.mkdir()
        (harness_dir / "triggers.test.ts").write_text(TRIGGERS_TS, encoding="utf-8")
        logged = []
        optimize_anything = types.ModuleType("gepa.optimize_anything")
        optimize_anything.log = logged.append
        gepa = types.ModuleType("gepa")
        gepa.optimize_anything = optimize_anything
        candidate = (
            f'---\nname: invoice-parser\ndescription: "{COMPLIANT_DESCRIPTION}"\n---\n\n{COMPLIANT_BODY}\n'
        )
        with mock.patch.dict(sys.modules, {"gepa": gepa, "gepa.optimize_anything": optimize_anything}):
            evaluator, harness = ae.build_evaluator("invoice-parser", self.tests)
            score, asi = evaluator(candidate, {})
        self.assertTrue(harness["has_triggers"])
        self.assertAlmostEqual(score, (1.0 + 2 / 3) / 2)
        self.assertNotIn("QualityIssues", asi)
        self.assertIn("FN: 'summarize my week...'", asi["TriggerFailures"])
        self.assertNotIn("FP:", asi["TriggerFailures"])
        self.assertEqual(len(logged), 1)


class CommandLineTests(FixtureTestCase):
    def test_score_json_reports_quality_and_trigger_accuracy(self):
        write_skill(self.skills, "invoice-parser")
        (self.tests / "invoice-parser").mkdir()
        (self.tests / "invoice-parser" / "triggers.test.ts").write_text(TRIGGERS_TS, encoding="utf-8")
        (self.tests / "invoice-parser" / "unit.test.ts").write_text("", encoding="utf-8")
        result = run_cli("score", "--skill", "invoice-parser", "--skills-dir", self.skills,
                         "--tests-dir", self.tests, "--json")
        self.assertEqual(result.returncode, 0, result.stderr)
        output = json.loads(result.stdout)
        self.assertEqual(output["quality_score"], 1.0)
        self.assertEqual(output["trigger_prompt_count"], 3)
        self.assertEqual(output["trigger_accuracy"], 0.67)
        self.assertEqual(
            (output["has_triggers_test"], output["has_integration_test"], output["has_unit_test"]),
            (True, False, True),
        )

    def test_score_text_output(self):
        write_skill(self.skills, "invoice-parser")
        result = run_cli("score", "--skill", "invoice-parser", "--skills-dir", self.skills,
                         "--tests-dir", self.tests)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("invoice-parser", result.stdout)
        self.assertIn("Quality:  1.00", result.stdout)

    def test_score_missing_inputs_exit_nonzero(self):
        missing_skill = run_cli("score", "--skill", "absent", "--skills-dir", self.skills,
                                "--tests-dir", self.tests, "--json")
        self.assertEqual(missing_skill.returncode, 1)
        self.assertIn("SKILL.md not found", json.loads(missing_skill.stdout)["error"])

        missing_dir = run_cli("score", "--skill", "absent", "--skills-dir", self.root / "nope",
                              "--tests-dir", self.tests, "--json")
        self.assertEqual(missing_dir.returncode, 1)
        self.assertEqual(missing_dir.stdout, "")
        self.assertIn("skills directory", missing_dir.stderr)

        missing_arg = run_cli("score", "--skills-dir", self.skills)
        self.assertEqual(missing_arg.returncode, 2)
        self.assertIn("--skill", missing_arg.stderr)

    def test_score_malformed_fixtures_exit_nonzero(self):
        skill = self.skills / "broken-frontmatter"
        skill.mkdir()
        (skill / "SKILL.md").write_text(
            '---\nname: broken-frontmatter\ndescription: "token---still-open"\n\n## Rules\n',
            encoding="utf-8",
        )
        write_skill(self.skills, "broken-triggers")
        (self.tests / "broken-triggers").mkdir()
        (self.tests / "broken-triggers" / "triggers.test.ts").write_text(
            "const shouldNotTrigger = ['bake a cake',\n", encoding="utf-8"
        )
        for name, message in (
            ("broken-frontmatter", "Unterminated frontmatter"),
            ("broken-triggers", "Unterminated should_not_trigger array"),
        ):
            with self.subTest(name=name):
                result = run_cli("score", "--skill", name, "--skills-dir", self.skills,
                                 "--tests-dir", self.tests, "--json")
                self.assertEqual(result.returncode, 1)
                output = json.loads(result.stdout)
                self.assertIn(message, output["error"])
                self.assertNotIn("quality_score", output)

    def test_score_all_json_sorts_results(self):
        write_skill(self.skills, "alpha", description="Short.", body="Plain body.")
        write_skill(self.skills, "zulu")
        (self.skills / ".hidden").mkdir()
        by_score = run_cli("score-all", "--skills-dir", self.skills, "--tests-dir", self.tests, "--json")
        by_name = run_cli("score-all", "--skills-dir", self.skills, "--tests-dir", self.tests,
                          "--json", "--sort", "name")
        self.assertEqual(by_score.returncode, 0, by_score.stderr)
        self.assertEqual(by_name.returncode, 0, by_name.stderr)
        scores = json.loads(by_score.stdout)
        self.assertEqual([r["skill"] for r in scores], ["alpha", "zulu"])
        self.assertLess(scores[0]["quality_score"], scores[1]["quality_score"])
        self.assertEqual(scores[1]["quality_score"], 1.0)
        self.assertEqual([r["skill"] for r in json.loads(by_name.stdout)], ["alpha", "zulu"])

        write_skill(self.skills, "aardvark")
        by_score = run_cli("score-all", "--skills-dir", self.skills, "--tests-dir", self.tests, "--json")
        by_name = run_cli("score-all", "--skills-dir", self.skills, "--tests-dir", self.tests,
                          "--json", "--sort", "name")
        self.assertEqual([r["skill"] for r in json.loads(by_score.stdout)], ["alpha", "aardvark", "zulu"])
        self.assertEqual([r["skill"] for r in json.loads(by_name.stdout)], ["aardvark", "alpha", "zulu"])

    def test_score_all_reports_errors_without_dropping_valid_results(self):
        write_skill(self.skills, "invoice-parser")
        (self.skills / "no-skill-file").mkdir()
        result = run_cli("score-all", "--skills-dir", self.skills, "--tests-dir", self.tests, "--json")
        self.assertEqual(result.returncode, 1)
        output = {r["skill"]: r for r in json.loads(result.stdout)}
        self.assertEqual(output["invoice-parser"]["quality_score"], 1.0)
        self.assertIn("SKILL.md not found", output["no-skill-file"]["error"])

        table = run_cli("score-all", "--skills-dir", self.skills, "--tests-dir", self.tests)
        self.assertEqual(table.returncode, 1)
        self.assertIn("ERROR", table.stdout)
        self.assertIn("1/2 skills at quality >= 0.80", table.stdout)

    def test_score_all_without_skills_is_an_error(self):
        result = run_cli("score-all", "--skills-dir", self.skills, "--tests-dir", self.tests, "--json")
        self.assertEqual(result.returncode, 1)
        self.assertEqual(result.stdout, "")
        self.assertIn("no skill directories", result.stderr)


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
