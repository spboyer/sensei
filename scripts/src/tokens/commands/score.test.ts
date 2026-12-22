/**
 * Tests for score.ts advisory checks
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { scoreSkillContent as publicScoreSkillContent } from '../../score.js';
import {
  checkModuleCount,
  classifyComplexity,
  checkNegativeDeltaRisk,
  checkProceduralContent,
  checkOverSpecificity,
  scoreSkill,
  scoreSkillContent,
  parseFrontmatter,
  checkFrontmatterStructure,
  checkAllowedFields,
  checkNameCompliance,
  checkDirectoryNameMatch,
  checkDescriptionCompliance,
  checkCompatibilityCompliance,
  checkLicenseRecommendation,
  checkVersionRecommendation,
  checkCrossModelDensity
} from './score.js';

describe('checkModuleCount', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'score-test-'));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('returns ok with 0 refs (no references/ dir)', () => {
    const result = checkModuleCount(tempDir);
    expect(result.name).toBe('module-count');
    expect(result.status).toBe('ok');
    expect(result.message).toMatch(/0/);
  });

  it('returns ok with 1 ref', () => {
    const refsDir = join(tempDir, 'references');
    mkdirSync(refsDir);
    writeFileSync(join(refsDir, 'one.md'), '# One');

    const result = checkModuleCount(tempDir);
    expect(result.status).toBe('ok');
    expect(result.message).toMatch(/1/);
  });

  it('reports 2 refs as contextual', () => {
    const refsDir = join(tempDir, 'references');
    mkdirSync(refsDir);
    writeFileSync(join(refsDir, 'one.md'), '# One');
    writeFileSync(join(refsDir, 'two.md'), '# Two');

    const result = checkModuleCount(tempDir);
    expect(result.status).toBe('ok');
    expect(result.message).toMatch(/2/);
  });

  it('reports 3 refs as contextual', () => {
    const refsDir = join(tempDir, 'references');
    mkdirSync(refsDir);
    writeFileSync(join(refsDir, 'one.md'), '# One');
    writeFileSync(join(refsDir, 'two.md'), '# Two');
    writeFileSync(join(refsDir, 'three.md'), '# Three');

    const result = checkModuleCount(tempDir);
    expect(result.status).toBe('ok');
    expect(result.message).toMatch(/3/);
  });

  it('reports 5 refs as contextual rather than a universal warning', () => {
    const refsDir = join(tempDir, 'references');
    mkdirSync(refsDir);
    for (let i = 1; i <= 5; i++) {
      writeFileSync(join(refsDir, `ref${i}.md`), `# Ref ${i}`);
    }

    const result = checkModuleCount(tempDir);
    expect(result.status).toBe('ok');
    expect(result.message).toMatch(/5/);
    expect(result.message).toContain('contextual');
    expect(result.evidence).toBeDefined();
  });

  it('ignores non-md files', () => {
    const refsDir = join(tempDir, 'references');
    mkdirSync(refsDir);
    writeFileSync(join(refsDir, 'one.md'), '# One');
    writeFileSync(join(refsDir, 'config.json'), '{}');
    writeFileSync(join(refsDir, 'notes.txt'), 'notes');

    const result = checkModuleCount(tempDir);
    expect(result.status).toBe('ok');
    expect(result.message).toMatch(/1/);
  });
});

describe('classifyComplexity', () => {
  it('classifies compact: 150 tokens, 1 module', () => {
    const result = classifyComplexity(150, 1);
    expect(result.name).toBe('complexity');
    expect(result.status).toBe('ok');
    expect(result.message).toContain('Compact');
  });

  it('classifies detailed: 350 tokens, 2 modules', () => {
    const result = classifyComplexity(350, 2);
    expect(result.status).toBe('optimal');
    expect(result.message).toContain('Detailed');
  });

  it('observes comprehensive complexity below the portable limit', () => {
    const result = classifyComplexity(600, 2);
    expect(result.status).toBe('ok');
    expect(result.message).toContain('Comprehensive');
  });

  it('observes comprehensive module counts without asserting harm', () => {
    const result = classifyComplexity(300, 5);
    expect(result.status).toBe('ok');
    expect(result.message).toContain('Comprehensive');
  });

  it('edge: exactly 200 tokens, 1 module → detailed', () => {
    const result = classifyComplexity(200, 1);
    expect(result.status).toBe('optimal');
    expect(result.message).toContain('Detailed');
  });

  it('edge: exactly 500 tokens, 3 modules → detailed', () => {
    const result = classifyComplexity(500, 3);
    expect(result.status).toBe('optimal');
    expect(result.message).toContain('Detailed');
  });

  it('edge: 501 tokens is an observation, not a warning', () => {
    const result = classifyComplexity(501, 1);
    expect(result.status).toBe('ok');
  });

  it('observes the portable 5000-token recommendation without duplicating policy gates', () => {
    const result = classifyComplexity(5001, 1);
    expect(result.status).toBe('ok');
    expect(result.message).toContain('5000-token');
    expect(result.message).toContain('configured token checks');
  });

  it('compact: 100 tokens, 0 modules', () => {
    const result = classifyComplexity(100, 0);
    expect(result.status).toBe('ok');
    expect(result.message).toContain('Compact');
  });

  it('199 tokens, 0 modules → compact (below 200, 0 refs)', () => {
    const result = classifyComplexity(199, 0);
    expect(result.status).toBe('ok');
  });
});

describe('checkNegativeDeltaRisk', () => {
  it('returns ok for clean content', () => {
    const content = '# My Skill\n\nDo the thing correctly.\n\n## Steps\n\nStep 1: Do it.\n';
    const result = checkNegativeDeltaRisk(content);
    expect(result.name).toBe('negative-delta-risk');
    expect(result.status).toBe('ok');
  });

  it('warns on "but alternatively" with conflicting steps', () => {
    const content = 'Step 1: Use npm.\n\nBut alternatively, you can use yarn.\n';
    const result = checkNegativeDeltaRisk(content);
    expect(result.status).toBe('warning');
    expect(result.message).toContain('conflicting');
  });

  it('warns on "however you can also"', () => {
    const content = 'Use git merge. However you can also use git rebase.\n';
    const result = checkNegativeDeltaRisk(content);
    expect(result.status).toBe('warning');
  });

  it('warns on multiple "Step 1:" blocks', () => {
    const content = 'Step 1: Do A.\nStep 2: Do B.\n\n## Alternative\n\nStep 1: Do C.\nStep 2: Do D.\n';
    const result = checkNegativeDeltaRisk(content);
    expect(result.status).toBe('warning');
    expect(result.message).toContain('Step 1');
  });

  it('returns ok for single-path procedure', () => {
    const content = 'Step 1: Install.\nStep 2: Configure.\nStep 3: Run.\n';
    const result = checkNegativeDeltaRisk(content);
    expect(result.status).toBe('ok');
  });

  it('reports constraint counts without inferring a negative delta', () => {
    const content = 'You must not do X. Never do Y. Always use Z. Must not skip Q. Never touch W. Forbidden to change R.\n';
    const result = checkNegativeDeltaRisk(content);
    expect(result.status).toBe('ok');
    expect(result.message).toContain('constraint');
    expect(result.message).toContain('behavioral review');
  });
});

describe('checkProceduralContent', () => {
  it('returns ok for procedural description with action verbs', () => {
    const desc = 'Deploy the application to Azure and configure the environment variables.';
    const result = checkProceduralContent(desc);
    expect(result.name).toBe('procedural-content');
    expect(result.status).toBe('ok');
  });

  it('warns on declarative-only description', () => {
    const desc = 'This is a tool. It handles data. The system is modular.';
    const result = checkProceduralContent(desc);
    expect(result.status).toBe('warning');
    expect(result.message).toContain('declarative');
  });

  it.each([
    'Editorial service: we review the feedback.',
    'Editorial service: we summarize the feedback.',
    'Editorial service: we summarise the feedback.'
  ])('does not count lead-only verbs as procedural action: %s', description => {
    const result = checkProceduralContent(description);
    expect(result.status).toBe('warning');
    expect(result.message).toContain('declarative');
  });

  it('returns ok for mixed content with some procedural elements', () => {
    const desc = 'A utility for working with files. First, extract the data, then transform it.';
    const result = checkProceduralContent(desc);
    expect(result.status).toBe('ok');
  });

  it('warns on empty description', () => {
    const result = checkProceduralContent('');
    expect(result.status).toBe('warning');
    expect(result.message).toContain('Empty');
  });

  it('warns on whitespace-only description', () => {
    const result = checkProceduralContent('   \n\t  ');
    expect(result.status).toBe('warning');
  });

  it('detects "set up" as action verb', () => {
    const desc = 'Set up the development environment for the project.';
    const result = checkProceduralContent(desc);
    expect(result.status).toBe('ok');
  });

  it('detects inflected actions without workflow keywords', () => {
    expect(checkProceduralContent('Safely migrates eligible Aspire resources.').status).toBe('ok');
    expect(checkProceduralContent('Running diagnostics for the selected AppHost.').status).toBe('ok');
    expect(checkProceduralContent('Detects AppHosts and selects the right sub-skill.').status).toBe('ok');
  });

  it('detects procedure keywords like "workflow"', () => {
    const desc = 'The workflow involves several stages of data handling.';
    const result = checkProceduralContent(desc);
    expect(result.status).toBe('ok');
  });
});

describe('checkOverSpecificity', () => {
  it('returns ok for generic content', () => {
    const content = 'Use environment variables for configuration. Run the build command.';
    const result = checkOverSpecificity(content);
    expect(result.name).toBe('over-specificity');
    expect(result.status).toBe('ok');
  });

  it('warns on absolute Unix paths', () => {
    const content = 'Copy the file to /usr/local/bin/mytool.';
    const result = checkOverSpecificity(content);
    expect(result.status).toBe('warning');
    expect(result.message).toContain('absolute Unix paths');
  });

  it('warns on absolute Windows paths', () => {
    const content = 'Install to C:\\Program Files\\MyApp.';
    const result = checkOverSpecificity(content);
    expect(result.status).toBe('warning');
    expect(result.message).toContain('absolute Windows paths');
  });

  it('warns on IP addresses', () => {
    const content = 'Connect to 192.168.1.100 for the database.';
    const result = checkOverSpecificity(content);
    expect(result.status).toBe('warning');
    expect(result.message).toContain('IP addresses');
  });

  it('does not treat operational URLs as accidental hardcoding by default', () => {
    const content = 'Download from https://myserver.example.com/builds/latest/app.zip.';
    const result = checkOverSpecificity(content);
    expect(result.status).toBe('ok');
  });

  it('allows github.com and docs URLs', () => {
    const content = 'See https://github.com/org/repo for source and https://docs.example.com/guide for docs.';
    const result = checkOverSpecificity(content);
    expect(result.status).toBe('ok');
  });

  it('returns ok for relative paths', () => {
    const content = 'Edit the file at ./src/config.ts or references/scoring.md.';
    const result = checkOverSpecificity(content);
    expect(result.status).toBe('ok');
  });

  it('does not treat ports as accidental hardcoding by default', () => {
    const content = 'The server runs on localhost:3000 and the API is on :8080.';
    const result = checkOverSpecificity(content);
    expect(result.status).toBe('ok');
  });

  it('detects multiple over-specificity issues', () => {
    const content = 'Copy /usr/bin/tool and connect to 10.0.0.1:8080.';
    const result = checkOverSpecificity(content);
    expect(result.status).toBe('warning');
    expect(result.message).toContain('absolute Unix paths');
    expect(result.message).toContain('IP addresses');
    expect(result.evidence).toContain('/usr/bin/tool');
    expect(result.evidence).toContain('10.0.0.1');
  });

  it('ignores paths, URLs, and ports inside code examples', () => {
    const content = 'Use this example: `C:\\\\Program Files\\\\Tool http://localhost:18888`.\n```bash\n/usr/bin/tool --port 8080\n```';
    expect(checkOverSpecificity(content).status).toBe('ok');
  });

  it('ignores indented code paths', () => {
    expect(checkOverSpecificity('Example:\n    /usr/bin/tool --flag\nContinue normally.').status).toBe('ok');
  });

  it('detects lowercase Windows paths without consuming following prose', () => {
    const result = checkOverSpecificity('Open c:\\Users\\alice\\config.json. Then continue.');
    expect(result.status).toBe('warning');
    expect(result.evidence).toContain('c:\\\\Users\\\\alice\\\\config.json');
    expect(result.evidence).not.toContain('Then continue');
  });

  it('detects Windows paths at line boundaries', () => {
    const result = checkOverSpecificity('Open C:\\Users\\alice\\file.txt\nThen continue.');
    expect(result.status).toBe('warning');
    expect(result.evidence).toContain('C:\\\\Users\\\\alice\\\\file.txt');
    expect(result.evidence).not.toContain('Then continue');
  });

  it('keeps nested shorter fences inside a longer outer fence', () => {
    const content = [
      '````markdown',
      '```bash',
      'C:\\Users\\alice\\file.txt',
      '```',
      '192.168.1.25',
      '````'
    ].join('\n');
    expect(checkOverSpecificity(content).status).toBe('ok');
  });

  it.each([
    'Connect to 10.1.2.',
    'Connect to 10.999.999.999.',
    'Connect to 192.168.1.1.2.'
  ])('does not accept malformed private IP literals: %s', content => {
    expect(checkOverSpecificity(content).status).toBe('ok');
  });
});

describe('checkCrossModelDensity', () => {
  it.each([
    '**WORKFLOW SKILL** - Wire services into an AppHost.',
    '**WORKFLOW SKILL** - Observe Aspire resources and telemetry.',
    '**WORKFLOW SKILL** - Author terminals for Aspire resources.',
    '**WORKFLOW SKILL** - Safely migrates eligible Aspire resources.',
    '**WORKFLOW SKILL** - Route deployment requests.',
    '**WORKFLOW SKILL** - Diagnoses runtime failures.',
    '**WORKFLOW SKILL** - First-run Aspire setup and guidance.',
    '**WORKFLOW SKILL** - Quickly deploy services.',
    '**WORKFLOW SKILL** - Running diagnostics.'
  ])('recognizes Aspire action leads: %s', description => {
    const lead = checkCrossModelDensity(description)
      .find(check => check.name === 'cross-model-lead-verb');
    expect(lead?.status).toBe('ok');
  });

  it.each([
    'Summarize meeting notes.',
    '**ANALYSIS SKILL** - Summarizes meeting notes.',
    '**ANALYSIS SKILL** - Summarises meeting notes.',
    '**ANALYSIS SKILL** - Summarising meeting notes.',
    '**ANALYSIS SKILL** - Summarizing meeting notes.',
    '**ANALYSIS SKILL** - Reviews editorial feedback.',
    'Review editorial feedback.',
    '**ANALYSIS SKILL** - Reviewing editorial feedback.',
    '**ANALYSIS SKILL** - Quickly reviews editorial feedback.',
    '**ANALYSIS SKILL** - Editorial assistant. Summarises meeting notes.'
  ])('recognizes summary and review action leads: %s', description => {
    const lead = checkCrossModelDensity(description)
      .find(check => check.name === 'cross-model-lead-verb');
    expect(lead?.status).toBe('ok');
  });

  it('keeps noun-led ambiguous descriptions advisory', () => {
    const lead = checkCrossModelDensity('**WORKFLOW SKILL** - Aspire project guidance and references.')
      .find(check => check.name === 'cross-model-lead-verb');
    expect(lead?.status).toBe('warning');
  });

  it('accepts a short domain role label followed by an action sentence', () => {
    const description = '**WORKFLOW SKILL** - Aspire router. Detects AppHosts, enforces guardrails, and selects the right sub-skill.';
    const lead = checkCrossModelDensity(description)
      .find(check => check.name === 'cross-model-lead-verb');
    expect(lead?.status).toBe('ok');
  });

  it.each([
    '**WORKFLOW SKILL** - Aspire router and distributed application orchestration guidance for complex multi-service repositories with extensive operational constraints. Detects AppHosts.',
    '**WORKFLOW SKILL** - Aspire router. Project guidance and reference material.'
  ])('does not allow long or non-action role preambles: %s', description => {
    const lead = checkCrossModelDensity(description)
      .find(check => check.name === 'cross-model-lead-verb');
    expect(lead?.status).toBe('warning');
  });

  it.each([
    '**WORKFLOW SKILL** - Runing diagnostics.',
    '**WORKFLOW SKILL** - Createes resources.'
  ])('rejects malformed inflections: %s', description => {
    const lead = checkCrossModelDensity(description)
      .find(check => check.name === 'cross-model-lead-verb');
    expect(lead?.status).toBe('warning');
  });

  it('treats long descriptions and negative boundaries as observations', () => {
    const description = `**WORKFLOW SKILL** - Wire applications safely. USE FOR: ${'detailed routing phrase '.repeat(30)} DO NOT USE FOR: unrelated tasks.`;
    const checks = checkCrossModelDensity(description);
    expect(checks.find(check => check.name === 'cross-model-word-count')?.status).toBe('ok');
    expect(checks.find(check => check.name === 'cross-model-anti-trigger')?.status).toBe('ok');
  });

  describe('trigger format with negative routing clauses (#127)', () => {
    const NEGATIVE_FOUND = 'Negative routing clause found; validate it with near-miss and sibling-routing cases';
    const NO_TRIGGER = 'Consider explicit scope or WHEN: phrases; no special keyword is required by the specification';
    const USE_FOR_TRIGGER = 'Uses USE FOR: trigger format (accepted Sensei convention)';
    const WHEN_TRIGGER = 'Uses WHEN: trigger format (Sensei convention)';

    function check(description: string, name: string) {
      return checkCrossModelDensity(description).find(c => c.name === name);
    }

    it.each([
      ['issue fixture', 'Analyze meeting notes. DO NOT USE FOR: sending messages.'],
      ['multiple spaces', 'Analyze meeting notes. DO  NOT   USE  FOR: sending messages.'],
      ['newlines', 'Analyze meeting notes. DO NOT\nUSE\nFOR: sending messages.'],
      ['straight apostrophe', "Analyze meeting notes. DON'T USE FOR: sending messages."],
      ['curly apostrophe', 'Analyze meeting notes. DON’T USE FOR: sending messages.'],
      ['no apostrophe', 'Analyze meeting notes. DONT USE FOR: sending messages.'],
      ['space before colon', 'Analyze meeting notes. DO NOT USE FOR : sending messages.'],
      ['lowercase', 'Analyze meeting notes. do not use for: sending messages.'],
      ['NOT FOR', 'Analyze meeting notes. NOT FOR: sending messages.'],
      ['DO NOT USE WHEN', 'Analyze meeting notes. DO NOT USE WHEN: sending messages.']
    ])('warns when only a negative clause is present (%s)', (_label, description) => {
      expect(check(description, 'cross-model-trigger-format')).toMatchObject({ status: 'warning', message: NO_TRIGGER });
      expect(check(description, 'cross-model-anti-trigger')).toMatchObject({ status: 'ok', message: NEGATIVE_FOUND });
    });

    it.each([
      ['positive first', 'Analyze meeting notes. USE FOR: summarizing meetings. DO NOT USE FOR: sending messages.'],
      ['negative first', 'Analyze meeting notes. DO NOT USE FOR: sending messages. USE FOR: summarizing meetings.'],
      ['space before colon', "Analyze meeting notes. DON'T USE FOR: sending messages. USE FOR : summarizing meetings."]
    ])('accepts a positive USE FOR: beside a negative clause (%s)', (_label, description) => {
      expect(check(description, 'cross-model-trigger-format')).toMatchObject({ status: 'ok', message: USE_FOR_TRIGGER });
      expect(check(description, 'cross-model-anti-trigger')?.message).toBe(NEGATIVE_FOUND);
    });

    it.each([
      'Analyze meeting notes. DO NOT USE FOR: examples labeled USE FOR: outside.',
      'Analyze meeting notes. DO NOT USE WHEN: a request says WHEN: classify.'
    ])('does not count positive markers inside a negative clause: %s', description => {
      expect(check(description, 'cross-model-trigger-format')).toMatchObject({ status: 'warning', message: NO_TRIGGER });
      expect(check(description, 'cross-model-anti-trigger')?.message).toBe(NEGATIVE_FOUND);
    });

    it.each([
      'Analyze meeting notes. WHEN: "summarize meeting". DO NOT USE FOR: sending messages.',
      'Analyze meeting notes. DO NOT USE WHEN: sending messages. WHEN: "summarize meeting".'
    ])('reports optimal for WHEN: beside a negative clause: %s', description => {
      expect(check(description, 'cross-model-trigger-format')).toMatchObject({ status: 'optimal', message: WHEN_TRIGGER });
    });

    it('warns for a plain description without trigger clauses', () => {
      const description = 'Analyze meeting notes.';
      expect(check(description, 'cross-model-trigger-format')).toMatchObject({ status: 'warning', message: NO_TRIGGER });
      expect(check(description, 'cross-model-anti-trigger')?.message).toBe('No negative routing clause found');
    });

    it('does not treat REUSE FOR: as a USE FOR: trigger', () => {
      expect(check('Analyze meeting notes. REUSE FOR: summarizing meetings.', 'cross-model-trigger-format'))
        .toMatchObject({ status: 'warning', message: NO_TRIGGER });
    });

    it('normalizes a negative-only description to a warning finding while the portable spec passes', () => {
      const result = scoreSkillContent('---\nname: anti\ndescription: "Analyze meeting notes. DO NOT USE FOR: sending messages."\n---\n\n# Analyze notes\n');
      expect(result.findings?.find(f => f.id === 'cross-model-trigger-format')?.state).toBe('warning');
      expect(result.findings?.find(f => f.id === 'cross-model-anti-trigger')?.message).toBe(NEGATIVE_FOUND);
      expect(result.profiles?.find(p => p.profile === 'portable-spec')?.state).toBe('pass');
    });
  });
});

// ---------------------------------------------------------------------------
// Spec Compliance Checks (agentskills.io/specification)
// ---------------------------------------------------------------------------

describe('parseFrontmatter', () => {
  it('parses valid frontmatter', () => {
    const content = '---\nname: my-skill\ndescription: A test skill.\n---\n# Body';
    const fm = parseFrontmatter(content);
    expect(fm).not.toBeNull();
    expect(fm!.name).toBe('my-skill');
    expect(fm!.description).toBe('A test skill.');
  });

  it('returns null for missing frontmatter', () => {
    expect(parseFrontmatter('# No frontmatter')).toBeNull();
  });

  it('parses multi-line description', () => {
    const content = '---\nname: my-skill\ndescription: |\n  Line one.\n  Line two.\n---\n';
    const fm = parseFrontmatter(content);
    expect(fm!.description).toContain('Line one');
    expect(fm!.description).toContain('Line two');
  });

  it('parses block scalar descriptions with chomping indicators', () => {
    const content = '---\nname: my-skill\ndescription: |-\n  Line one.\n  Line two.\n---\n';
    const fm = parseFrontmatter(content);
    expect(fm!.description).toContain('Line one');
    expect(fm!.description).toContain('Line two');
    expect(fm!.description).not.toContain('|-');
  });
});

describe('checkFrontmatterStructure', () => {
  it('passes for valid frontmatter with required fields', () => {
    const content = '---\nname: my-skill\ndescription: A skill.\n---\n# Body';
    const result = checkFrontmatterStructure(content);
    expect(result.status).toBe('ok');
  });

  it('warns when content does not start with ---', () => {
    const result = checkFrontmatterStructure('# No frontmatter');
    expect(result.status).toBe('warning');
    expect(result.message).toContain('must start with');
  });

  it('warns when name is missing', () => {
    const content = '---\ndescription: A skill.\n---\n';
    const result = checkFrontmatterStructure(content);
    expect(result.status).toBe('warning');
    expect(result.message).toContain('name');
  });

  it('warns when description is missing', () => {
    const content = '---\nname: my-skill\n---\n';
    const result = checkFrontmatterStructure(content);
    expect(result.status).toBe('warning');
    expect(result.message).toContain('description');
  });
});

describe('checkAllowedFields', () => {
  it('passes for spec-allowed fields only', () => {
    const fields = { name: 'x', description: 'y', license: 'MIT', metadata: {} };
    const result = checkAllowedFields(fields);
    expect(result.status).toBe('ok');
  });

  it('warns on unknown fields', () => {
    const fields = { name: 'x', description: 'y', version: '1.0', author: 'me' };
    const result = checkAllowedFields(fields);
    expect(result.status).toBe('warning');
    expect(result.message).toContain('version');
    expect(result.message).toContain('author');
  });

  it('allows allowed-tools field', () => {
    const fields = { name: 'x', description: 'y', 'allowed-tools': 'Bash Read' };
    const result = checkAllowedFields(fields);
    expect(result.status).toBe('ok');
  });
});

describe('checkNameCompliance', () => {
  it('passes for valid kebab-case name', () => {
    const result = checkNameCompliance('pdf-processor');
    expect(result.status).toBe('ok');
  });

  it('warns on uppercase letters', () => {
    const result = checkNameCompliance('PDF-Processor');
    expect(result.status).toBe('warning');
    expect(result.message).toContain('lowercase');
  });

  it('warns on leading hyphen', () => {
    const result = checkNameCompliance('-bad-name');
    expect(result.status).toBe('warning');
    expect(result.message).toContain('start or end');
  });

  it('warns on trailing hyphen', () => {
    const result = checkNameCompliance('bad-name-');
    expect(result.status).toBe('warning');
    expect(result.message).toContain('start or end');
  });

  it('warns on consecutive hyphens', () => {
    const result = checkNameCompliance('bad--name');
    expect(result.status).toBe('warning');
    expect(result.message).toContain('consecutive');
  });

  it('warns on underscores', () => {
    const result = checkNameCompliance('bad_name');
    expect(result.status).toBe('warning');
    expect(result.message).toContain('only lowercase');
  });

  it('warns when exceeding 64 chars', () => {
    const longName = 'a'.repeat(65);
    const result = checkNameCompliance(longName);
    expect(result.status).toBe('warning');
    expect(result.message).toContain('64');
  });

  it('passes at exactly 64 chars', () => {
    const name = 'a'.repeat(64);
    const result = checkNameCompliance(name);
    expect(result.status).toBe('ok');
  });
});

describe('checkDirectoryNameMatch', () => {
  it('passes when directory matches name', () => {
    const result = checkDirectoryNameMatch('/skills/my-skill', 'my-skill');
    expect(result.status).toBe('ok');
  });

  it('warns when directory does not match', () => {
    const result = checkDirectoryNameMatch('/skills/other-name', 'my-skill');
    expect(result.status).toBe('warning');
    expect(result.message).toContain('other-name');
    expect(result.message).toContain('my-skill');
  });
});

describe('checkDescriptionCompliance', () => {
  it('passes for valid description', () => {
    const result = checkDescriptionCompliance('A useful skill that does things.');
    expect(result.status).toBe('ok');
  });

  it('warns on empty description', () => {
    const result = checkDescriptionCompliance('');
    expect(result.status).toBe('warning');
    expect(result.message).toContain('non-empty');
  });

  it('warns when exceeding 1024 chars', () => {
    const result = checkDescriptionCompliance('x'.repeat(1025));
    expect(result.status).toBe('warning');
    expect(result.message).toContain('1024');
  });

  it('passes at exactly 1024 chars', () => {
    const result = checkDescriptionCompliance('x'.repeat(1024));
    expect(result.status).toBe('ok');
  });
});

describe('checkCompatibilityCompliance', () => {
  it('passes when not present', () => {
    const result = checkCompatibilityCompliance(undefined);
    expect(result.status).toBe('ok');
  });

  it('passes for valid compatibility', () => {
    const result = checkCompatibilityCompliance('Requires git, docker');
    expect(result.status).toBe('ok');
  });

  it('warns when exceeding 500 chars', () => {
    const result = checkCompatibilityCompliance('x'.repeat(501));
    expect(result.status).toBe('warning');
    expect(result.message).toContain('500');
  });
});

describe('checkLicenseRecommendation', () => {
  it('returns optimal when license is present', () => {
    const result = checkLicenseRecommendation({ name: 'x', description: 'y', license: 'MIT' });
    expect(result.status).toBe('optimal');
    expect(result.message).toContain('MIT');
  });

  it('warns when license is missing', () => {
    const result = checkLicenseRecommendation({ name: 'x', description: 'y' });
    expect(result.status).toBe('warning');
    expect(result.message).toContain('optional');
  });

  it('warns when license is empty string', () => {
    const result = checkLicenseRecommendation({ name: 'x', description: 'y', license: '  ' });
    expect(result.status).toBe('warning');
  });
});

describe('checkVersionRecommendation', () => {
  it('returns optimal when metadata.version is present', () => {
    const result = checkVersionRecommendation({ name: 'x', metadata: { version: '1.0' } });
    expect(result.status).toBe('optimal');
    expect(result.message).toContain('1.0');
  });

  it('warns when metadata is missing', () => {
    const result = checkVersionRecommendation({ name: 'x', description: 'y' });
    expect(result.status).toBe('warning');
    expect(result.message).toContain('optional');
  });

  it('warns when metadata exists but has no version', () => {
    const result = checkVersionRecommendation({ name: 'x', metadata: { author: 'me' } });
    expect(result.status).toBe('warning');
  });

  it('warns when version is empty string', () => {
    const result = checkVersionRecommendation({ name: 'x', metadata: { version: '  ' } });
    expect(result.status).toBe('warning');
  });
});

// ---------------------------------------------------------------------------
// Integration: scoreSkill
// ---------------------------------------------------------------------------

describe('scoreSkillContent', () => {
  const skillContent = [
    '---',
    'name: memory-skill',
    'description: "Deploy and configure applications. WHEN: deploy app, configure app."',
    '---',
    '',
    '# Memory Skill',
    '',
    'Step 1: Build.',
    'Step 2: Deploy.',
    ''
  ].join('\n');

  it('scores in-memory content without a filesystem path', () => {
    const result = scoreSkillContent(skillContent);

    expect(result.skillPath).toBe('<memory>');
    expect(result.moduleCount).toBe(0);
    expect(result.tokenCount).toBeGreaterThan(0);
    expect(result.checks).toHaveLength(11);

    const specNames = result.specChecks.map(c => c.name);
    expect(specNames).toContain('spec-frontmatter');
    expect(specNames).toContain('spec-name');
    expect(specNames).not.toContain('spec-dir-match');
  });

  it('uses optional path metadata for directory-name checks', () => {
    const result = scoreSkillContent(skillContent, { path: '/skills/memory-skill' });
    const dirCheck = result.specChecks.find(c => c.name === 'spec-dir-match');

    expect(result.skillPath).toBe('/skills/memory-skill');
    expect(dirCheck?.status).toBe('ok');
  });

  it('uses caller-provided module counts for module and complexity checks', () => {
    const result = scoreSkillContent(skillContent, { moduleCount: 4 });

    expect(result.moduleCount).toBe(4);
    expect(result.complexity).toBe('comprehensive');
    expect(result.checks.find(c => c.name === 'module-count')?.status).toBe('ok');
  });

  it('is exported from the public scorer entry point', () => {
    const result = publicScoreSkillContent(skillContent);

    expect(result.skillPath).toBe('<memory>');
    expect(result.checks.map(c => c.name)).toContain('module-count');
  });
});

describe('scoreSkill', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'score-skill-test-'));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('runs all checks and returns correct structure', () => {
    const skillContent = [
      '---',
      'name: test-skill',
      'description: |',
      '  **WORKFLOW SKILL** - Deploy and configure the application.',
      '  USE FOR: deploying apps.',
      '  DO NOT USE FOR: local development.',
      '---',
      '',
      '# Test Skill',
      '',
      'Step 1: Run the build.',
      'Step 2: Deploy.',
      ''
    ].join('\n');

    writeFileSync(join(tempDir, 'SKILL.md'), skillContent);
    const refsDir = join(tempDir, 'references');
    mkdirSync(refsDir);
    writeFileSync(join(refsDir, 'guide.md'), '# Guide');
    writeFileSync(join(refsDir, 'api.md'), '# API');

    const result = scoreSkill(tempDir);
    const contentResult = scoreSkillContent(skillContent, { path: tempDir, moduleCount: 2 });

    expect(result.skillPath).toBe(tempDir);
    expect(result).toEqual(contentResult);
    expect(result.checks).toHaveLength(11);
    expect(result.specChecks.length).toBeGreaterThan(0);
    expect(result.tokenCount).toBeGreaterThan(0);
    expect(result.moduleCount).toBe(2);

    const checkNames = result.checks.map(c => c.name);
    expect(checkNames).toContain('module-count');
    expect(checkNames).toContain('complexity');
    expect(checkNames).toContain('negative-delta-risk');
    expect(checkNames).toContain('procedural-content');
    expect(checkNames).toContain('over-specificity');
    expect(checkNames).toContain('cross-model-word-count');
    expect(checkNames).toContain('cross-model-anti-trigger');
    expect(checkNames).toContain('cross-model-lead-verb');
    expect(checkNames).toContain('cross-model-trigger-format');

    const specNames = result.specChecks.map(c => c.name);
    expect(specNames).toContain('spec-frontmatter');
    expect(specNames).toContain('spec-name');
    expect(specNames).toContain('spec-description');
  });

  it('handles missing SKILL.md with path-validation warning', () => {
    const result = scoreSkill(tempDir);
    expect(result.tokenCount).toBe(0);
    expect(result.checks).toHaveLength(1);
    expect(result.checks[0].name).toBe('path-validation');
    expect(result.checks[0].status).toBe('warning');
    expect(result.checks[0].message).toContain('No SKILL.md found');
  });

  it('handles non-existent directory with path-validation warning', () => {
    const result = scoreSkill(join(tempDir, 'does-not-exist'));
    expect(result.tokenCount).toBe(0);
    expect(result.checks).toHaveLength(1);
    expect(result.checks[0].name).toBe('path-validation');
    expect(result.checks[0].status).toBe('warning');
    expect(result.checks[0].message).toContain('does not exist');
  });

  it('detects comprehensive complexity for large skill', () => {
    const longContent = '---\nname: big-skill\ndescription: |\n  ' + 'x'.repeat(2500) + '\n---\n';
    writeFileSync(join(tempDir, 'SKILL.md'), longContent);

    const result = scoreSkill(tempDir);
    expect(result.complexity).toBe('comprehensive');
  });
});
