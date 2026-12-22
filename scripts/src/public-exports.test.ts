import { describe, expect, it } from 'vitest';
import { parseFrontmatter } from './parse.js';
import { checkCrossModelDensity, checkNameCompliance } from './checks.js';
import { scoreSkillContent, validateHostProfile } from './score.js';

describe('public export modules', () => {
  const content = `---
name: sample-skill
description: "Analyze sample skills. WHEN: \\"sample skill\\", \\"skill check\\"."
---

# Sample Skill
`;

  it('exports parsing helpers from @spboyer/sensei/parse', () => {
    expect(parseFrontmatter(content)?.name).toBe('sample-skill');
  });

  it('exports check helpers from @spboyer/sensei/checks', () => {
    expect(checkNameCompliance('sample-skill').status).toBe('ok');
  });

  it('does not count a negative clause as a positive trigger through @spboyer/sensei/checks (#127)', () => {
    const checks = checkCrossModelDensity('Analyze meeting notes. DO NOT USE FOR: sending messages.');
    expect(checks.find(check => check.name === 'cross-model-trigger-format')?.status).toBe('warning');
    expect(checks.find(check => check.name === 'cross-model-anti-trigger')?.message)
      .toBe('Negative routing clause found; validate it with near-miss and sibling-routing cases');
  });

  it('exports scoring helpers from @spboyer/sensei/score', () => {
    const result = scoreSkillContent(content);
    expect(result.skillPath).toBe('<memory>');
    expect(result.profiles).toBeDefined();
    expect(validateHostProfile({ name: 'sample', description: 'sample' }, 'portable')[0].state).toBe('pass');
  });
});
