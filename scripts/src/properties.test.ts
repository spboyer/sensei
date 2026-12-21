import { resolve, sep } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { EvidenceFinding, FindingState, QualityProfile } from './evidence.js';
import { summarizeProfiles } from './evidence.js';
import { isContainedPath } from './repository-analysis.js';
import { parseFrontmatter } from './tokens/commands/score.js';

const DEFAULT_SEED = 98;
const NUM_RUNS = 100;

// Reproduce a counterexample with the seed and path printed by fast-check:
// SENSEI_PROPERTY_SEED=<seed> SENSEI_PROPERTY_PATH=<path> npx vitest run src/properties.test.ts -t "<property>"
function propertyParameters(): fc.Parameters<unknown> {
  const rawSeed = process.env.SENSEI_PROPERTY_SEED;
  const seed = rawSeed === undefined || rawSeed === '' ? DEFAULT_SEED : Number(rawSeed);
  if (!Number.isSafeInteger(seed)) {
    throw new Error(`SENSEI_PROPERTY_SEED must be an integer, got: ${rawSeed}`);
  }
  const path = process.env.SENSEI_PROPERTY_PATH;
  return { seed, numRuns: NUM_RUNS, ...(path ? { path, endOnFailure: true } : {}) };
}

function assertProperty<Ts extends [unknown, ...unknown[]]>(property: fc.IProperty<Ts>): void {
  fc.assert(property, propertyParameters() as fc.Parameters<Ts>);
}

describe('property test configuration', () => {
  it('reports the seed, replay path, and counterexample on failure', () => {
    let message = '';
    try {
      assertProperty(fc.property(fc.nat(), value => value < 0));
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toMatch(new RegExp(`seed: ${propertyParameters().seed}, path: "\\d+`));
    expect(message).toContain('Counterexample: [0]');
  });
});

const PROFILES: readonly QualityProfile[] = [
  'portable-spec',
  'host-compatibility',
  'information-architecture',
  'behavioral-evidence',
  'safety-supply-chain',
  'lifecycle-health'
];
const STATES: readonly FindingState[] = ['pass', 'fail', 'warning', 'unknown', 'not-applicable'];

const findingArbitrary: fc.Arbitrary<EvidenceFinding> = fc
  .record({
    id: fc.string({ maxLength: 12 }),
    profile: fc.constantFrom(...PROFILES),
    state: fc.constantFrom(...STATES)
  })
  .map(({ id, profile, state }) => ({
    id,
    profile,
    state,
    basis: 'spec',
    severity: state === 'fail' ? 'error' : 'info',
    evidenceLevel: 'statically-verified',
    message: `${profile}:${state}`
  }));

const findingsArbitrary = fc.array(findingArbitrary, { maxLength: 40 });

describe('summarizeProfiles properties', () => {
  it('counts every finding exactly once under its profile', () => {
    assertProperty(fc.property(findingsArbitrary, findings => {
      const summaries = summarizeProfiles(findings);
      expect(summaries.map(summary => summary.profile)).toEqual(PROFILES);
      for (const summary of summaries) {
        for (const state of STATES) {
          const expected = findings.filter(f => f.profile === summary.profile && f.state === state).length;
          expect(summary.counts[state]).toBe(expected);
        }
      }
      const total = summaries.reduce(
        (sum, summary) => sum + Object.values(summary.counts).reduce((a, b) => a + b, 0),
        0
      );
      expect(total).toBe(findings.length);
    }));
  });

  it('is invariant under permutation of findings', () => {
    const permuted = findingsArbitrary.chain(findings =>
      fc.tuple(
        fc.constant(findings),
        fc.shuffledSubarray(findings, { minLength: findings.length, maxLength: findings.length })
      )
    );
    assertProperty(fc.property(permuted, ([findings, shuffled]) => {
      expect(summarizeProfiles(shuffled)).toEqual(summarizeProfiles(findings));
    }));
  });

  it('never converts failures or unknowns into passes', () => {
    assertProperty(fc.property(findingsArbitrary, findings => {
      for (const summary of summarizeProfiles(findings)) {
        const { counts, state } = summary;
        if (counts.fail > 0) expect(state).toBe('fail');
        else if (counts.unknown > 0) expect(state).toBe('unknown');
        else if (counts.warning > 0) expect(state).toBe('warning');
        if (state === 'pass') {
          expect(counts.pass).toBeGreaterThan(0);
          expect(counts.fail + counts.unknown + counts.warning).toBe(0);
        }
      }
    }));
  });

  it('keeps a decided profile state when passing or not-applicable findings are added', () => {
    const extras = fc.array(
      fc.record({ profile: fc.constantFrom(...PROFILES), state: fc.constantFrom<FindingState>('pass', 'not-applicable') }),
      { minLength: 1, maxLength: 10 }
    );
    assertProperty(fc.property(findingsArbitrary, extras, (findings, additions) => {
      const before = summarizeProfiles(findings);
      const after = summarizeProfiles([
        ...findings,
        ...additions.map(({ profile, state }): EvidenceFinding => ({
          id: 'extra', profile, state, basis: 'spec', severity: 'info',
          evidenceLevel: 'statically-verified', message: 'extra'
        }))
      ]);
      before.forEach((summary, index) => {
        if (summary.state === 'fail' || summary.state === 'unknown' || summary.state === 'warning') {
          expect(after[index].state).toBe(summary.state);
        }
      });
    }));
  });
});

function isYamlPrintable(codePoint: number): boolean {
  return (
    codePoint === 0x09 ||
    (codePoint >= 0x20 && codePoint <= 0x7e) ||
    (codePoint >= 0xa0 && codePoint <= 0xd7ff) ||
    (codePoint >= 0xe000 && codePoint <= 0xfffd && codePoint !== 0xfeff) ||
    codePoint >= 0x10000
  ) && codePoint !== 0x2028 && codePoint !== 0x2029;
}

function toDoubleQuoted(value: string): string {
  let out = '"';
  for (const char of value) {
    const codePoint = char.codePointAt(0) as number;
    if (char === '\\' || char === '"') out += `\\${char}`;
    else if (isYamlPrintable(codePoint)) out += char;
    else if (codePoint <= 0xffff) out += `\\u${codePoint.toString(16).padStart(4, '0')}`;
    else out += `\\U${codePoint.toString(16).padStart(8, '0')}`;
  }
  return `${out}"`;
}

function toSingleQuoted(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

const YAML_SIGNIFICANT = ['"', "'", '\\', ':', '#', '-', '?', ',', '[', ']', '{', '}', '&', '*', '!', '|', '>', '%', '@', '`', ' ', '\t'];
const scalarUnit = fc.oneof(
  { weight: 3, arbitrary: fc.constantFrom(...YAML_SIGNIFICANT) },
  { weight: 3, arbitrary: fc.string({ unit: 'grapheme', minLength: 1, maxLength: 1 }) },
  { weight: 2, arbitrary: fc.string({ unit: 'binary', minLength: 1, maxLength: 1 }) },
  { weight: 1, arbitrary: fc.constantFrom('\n', '\r', '\0', '\u0085', '\u2028', '\u2029', '\ufeff', '\u001b') }
);
const scalarValue = fc.oneof(
  fc.string({ unit: scalarUnit, maxLength: 64 }),
  fc.string({ unit: scalarUnit, minLength: 1020, maxLength: 1030 })
);

function parseDescription(scalar: string): ReturnType<typeof parseFrontmatter> {
  return parseFrontmatter(`---\nname: property-skill\ndescription: ${scalar}\n---\n# Body\n`);
}

describe('parseFrontmatter quoted scalar properties', () => {
  it('preserves double-quoted string values, including escapes and boundary lengths', () => {
    assertProperty(fc.property(scalarValue, value => {
      const parsed = parseDescription(toDoubleQuoted(value));
      expect(parsed?.errors).toBeUndefined();
      expect(parsed?.description).toBe(value);
      expect(parsed?.fields['description']).toBe(value);
    }));
  });

  it('preserves single-quoted string values with doubled apostrophes', () => {
    const singleQuotable = scalarValue.filter(value =>
      [...value].every(char => isYamlPrintable(char.codePointAt(0) as number))
    );
    assertProperty(fc.property(singleQuotable, value => {
      const parsed = parseDescription(toSingleQuoted(value));
      expect(parsed?.errors).toBeUndefined();
      expect(parsed?.description).toBe(value);
    }));
  });
});

// Root segment names use letters the generated segment alphabet cannot produce,
// so escaped paths can never re-enter the root by renaming back into it.
const ROOT = resolve(sep, 'zz-property', 'root-zz');
const SEPARATORS = process.platform === 'win32' ? ['\\', '/'] : ['/'];
const plainSegmentName = fc
  .string({ unit: fc.constantFrom('a', 'b', 'c', '0', '9', '.', '-', '_'), minLength: 1, maxLength: 8 })
  .filter(name => name !== '.' && name !== '..');
// Names such as `..a` look like parent references by prefix but are descendants.
const segmentName = fc.oneof(plainSegmentName, plainSegmentName.map(name => `..${name}`));
const separator = fc.constantFrom(...SEPARATORS);

function joinSegments(segments: readonly string[], separators: readonly string[]): string {
  return segments.reduce((path, segment, index) => `${path}${separators[index]}${segment}`, ROOT);
}

function candidatePath(segments: readonly string[]): fc.Arbitrary<string> {
  return fc
    .array(separator, { minLength: segments.length, maxLength: segments.length })
    .map(separators => joinSegments(segments, separators));
}

describe('isContainedPath properties', () => {
  it('accepts normalized descendants of the root', () => {
    const step = fc.oneof(
      segmentName.map(name => [name]),
      fc.constantFrom(['.'], ['']),
      segmentName.map(name => [name, '..'])
    );
    const descendant = fc.array(step, { maxLength: 10 }).chain(steps => candidatePath(steps.flat()));
    assertProperty(fc.property(descendant, candidate => {
      expect(isContainedPath(ROOT, candidate)).toBe(true);
    }));
  });

  it('rejects paths that escape the root with ..', () => {
    const escape = fc
      .tuple(
        fc.array(segmentName, { maxLength: 4 }),
        fc.integer({ min: 1, max: 3 }),
        fc.array(segmentName, { maxLength: 4 })
      )
      .chain(([prefix, extraParents, suffix]) =>
        candidatePath([...prefix, ...Array<string>(prefix.length + extraParents).fill('..'), ...suffix])
      );
    assertProperty(fc.property(escape, candidate => {
      expect(isContainedPath(ROOT, candidate)).toBe(false);
    }));
  });
});
