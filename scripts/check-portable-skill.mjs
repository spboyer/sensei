import { readFileSync } from 'node:fs';
import { scoreSkillContent } from './src/tokens/commands/score.ts';

const content = readFileSync('SKILL.md', 'utf8');
// The distributed skill directory is sensei, regardless of the checkout name.
const { specChecks, checks } = scoreSkillContent(content, { path: 'sensei', profile: 'portable' });
const failures = specChecks.filter(check => check.status === 'warning');
for (const { name, message } of failures) {
  console.error(`SKILL.md portable spec error [${name}]: ${message}`);
}
for (const { name, message } of checks.filter(check => check.status === 'warning')) {
  console.log(`SKILL.md advisory [${name}]: ${message}`);
}

if (failures.length > 0) {
  process.exitCode = 1;
} else {
  console.log('SKILL.md passes portable spec checks.');
}
