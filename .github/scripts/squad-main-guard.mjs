const curated = new Set([
  'team.md', 'decisions.md', 'routing.md', 'ceremonies.md',
  'model-policy.md', 'config.json', 'ralph-instructions.md', 'memory/config.json',
]);

export function isForbiddenTeamChange({ filename, previous_filename, status, changes }) {
  if (status === 'removed') return false;
  if (status === 'renamed' && changes === 0 &&
      previous_filename?.startsWith('.ai-team/') &&
      filename === previous_filename.replace('.ai-team/', '.squad/')) {
    return false;
  }

  if (filename.startsWith('.squad/')) {
    const relative = filename.slice('.squad/'.length);
    if (curated.has(relative)) return false;
    if (/^agents\/[a-z0-9]+(?:-[a-z0-9]+)*\/charter\.md$/.test(relative)) return false;
    if (/^casting\/(?:registry|history|policy|registry-history\.commit)\.json$/.test(relative)) return false;
    if (/^casting\/(?:legacy-v0\.4\.1|legacy-archive-[a-f0-9]{64})\/(?:registry|history|policy)\.json$/.test(relative)) {
      return false;
    }
    if (relative.startsWith('templates/') && !relative.endsWith('.local-backup') &&
        !relative.split('/').some(part => part === '.' || part === '..' || part === '') &&
        !/[\\\r\n]/.test(relative)) return false;
    return true;
  }
  if (filename === '.ai-team/team.md' || filename === '.ai-team/decisions.md') {
    return false;
  }

  const charter = /^\.ai-team\/agents\/([^/\\\r\n]+)\/charter\.md$/.exec(filename);
  if (charter && charter[0] === filename && charter[1] !== '.' && charter[1] !== '..') {
    return false;
  }

  return filename === '.squad' || filename === '.ai-team' || filename.startsWith('.ai-team/') ||
    filename === 'team-docs' || filename.startsWith('team-docs/');
}
