import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { scoreSkillContent } from './score.js';

interface Fixture {
  source: string;
  commit: string;
  validator: string;
  cases: Array<{
    id: string;
    directory: string;
    content: string;
    valid: boolean;
  }>;
}

const fixturePath = fileURLToPath(new URL('./fixtures/agentskills-validator.json', import.meta.url));
function loadFixture(): Fixture | Error {
  try {
    return JSON.parse(readFileSync(fixturePath, 'utf8')) as Fixture;
  } catch (cause) {
    return new Error(`Cannot read parity fixture: ${fixturePath}`, { cause });
  }
}
const fixture = loadFixture();
const senseiDifferences = new Map([
  ['numeric-description', {
    name: 'spec-frontmatter',
    message: 'description (must be a string)',
  }],
  ['unicode-name', {
    name: 'spec-name',
    message: 'only lowercase letters, digits, and hyphens allowed',
  }],
]);

describe('canonical Agent Skills parity corpus', () => {
  it('has the exact upstream pin and a well-formed corpus', () => {
    if (fixture instanceof Error) throw fixture;
    expect(fixture).toMatchObject({
      source: 'https://github.com/agentskills/agentskills',
      commit: '83021e2be457a9b6679148719c1f6074f0ad975e',
      validator: 'skills-ref/src/skills_ref/validator.py',
    });
    expect(Array.isArray(fixture.cases)).toBe(true);
    expect(fixture.cases.length).toBeGreaterThanOrEqual(12);
    const ids = new Set<string>();
    const inputs = new Set<string>();
    const outcomes = new Set<boolean>();
    for (const [index, entry] of fixture.cases.entries()) {
      expect(entry, `fixture row ${index}`).toEqual({
        id: expect.stringMatching(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
        directory: expect.stringMatching(/^[\p{L}\p{N}_-]+$/u),
        content: expect.stringMatching(/^---\n[\s\S]+\n---\n$/),
        valid: expect.any(Boolean),
      });
      const { id, directory, content, valid } = entry;
      expect(ids.has(id), `duplicate case ID: ${id}`).toBe(false);
      const input = JSON.stringify([directory, content]);
      expect(inputs.has(input), `duplicate input: ${id}`).toBe(false);
      ids.add(id);
      inputs.add(input);
      outcomes.add(valid);
    }
    expect(outcomes).toEqual(new Set([true, false]));
    for (const id of senseiDifferences.keys()) {
      expect(ids.has(id), `missing documented difference: ${id}`).toBe(true);
    }
  });

  it.each(fixture && !(fixture instanceof Error) && Array.isArray(fixture.cases) ? fixture.cases : [])('$id checks the captured validator result', ({
    id, directory, content, valid,
  }) => {
    const { specChecks } = scoreSkillContent(content, { path: directory });
    const warnings = specChecks.filter(check => check.status === 'warning');
    const difference = senseiDifferences.get(id);
    if (difference) {
      expect(valid).toBe(true);
      expect(warnings).toEqual([expect.objectContaining({
        name: difference.name,
        message: expect.stringContaining(difference.message),
      })]);
    } else {
      expect(warnings.length === 0, warnings.map(check => check.message).join('; ')).toBe(valid);
    }
  });
});
