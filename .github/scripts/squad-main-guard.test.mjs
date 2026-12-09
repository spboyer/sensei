import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { isForbiddenTeamChange } from './squad-main-guard.mjs';
import { routeArea } from './squad-routing.mjs';

const curated = [
  '.squad/team.md',
  '.squad/routing.md',
  '.squad/ceremonies.md',
  '.squad/decisions.md',
  '.squad/model-policy.md',
  '.squad/config.json',
  '.squad/ralph-instructions.md',
  '.squad/memory/config.json',
  '.squad/agents/danny/charter.md',
  '.squad/agents/fact-checker/charter.md',
  '.squad/casting/registry.json',
  '.squad/casting/history.json',
  '.squad/casting/policy.json',
  '.squad/casting/registry-history.commit.json',
  '.squad/casting/legacy-v0.4.1/history.json',
  `.squad/casting/legacy-archive-${'a'.repeat(64)}/registry.json`,
  '.squad/templates/.shipped-manifest.json',
  '.squad/templates/skills/squad/SKILL.md',
  '.ai-team/team.md',
  '.ai-team/decisions.md',
  '.ai-team/agents/rusty/charter.md',
  '.ai-team/agents/new-agent/charter.md',
];

const blocked = [
  '.squad',
  '.squad/',
  '.squad/agents/danny/history.md',
  '.squad/agents/rusty/history-archive.md',
  '.squad/log/session.md',
  '.squad/orchestration-log/session.md',
  '.squad/decisions/inbox/model.md',
  '.squad/memory/index.json',
  '.squad/memory/audit.jsonl',
  '.squad/identity/now.md',
  '.squad/sessions/session.json',
  '.squad/.cache/models.json',
  '.squad/casting/other.json',
  '.squad/skills/learned/SKILL.md',
  '.squad/other.md',
  '.ai-team',
  '.ai-team/',
  '.ai-team/agents/rusty/history.md',
  '.ai-team/agents/rusty/history-archive.md',
  '.ai-team/log/session.md',
  '.ai-team/decisions/inbox/model.md',
  '.ai-team/casting/policy.json',
  '.ai-team/casting/registry.json',
  '.ai-team/routing.md',
  '.ai-team/ceremonies.md',
  '.ai-team/orchestration-log.md',
  '.ai-team/skills/example/SKILL.md',
  '.ai-team/other.md',
  'team-docs',
  'team-docs/',
  'team-docs/policy.md',
];

const lookalikes = [
  '.squad/Team.md',
  '.squad/config.json.bak',
  '.squad/agents/nested/danny/charter.md',
  '.squad/agents/../charter.md',
  '.squad/agents/danny/charter.md\n',
  '.squad/casting/legacy-archive-not-a-hash/registry.json',
  '.squad/templates/../sessions/session.json',
  '.squad/templates/nested\\session.json',
  '.squad/templates/nested\nsession.json',
  '.squad/templates//charter.md',
  '.squad/templates/charter.md.local-backup',
  '.ai-team/team.md.bak',
  '.ai-team/Team.md',
  '.ai-team/decisions.md/extra',
  '.ai-team/agents/rusty/charter.md.bak',
  '.ai-team/agents/rusty/Charter.md',
  '.ai-team/agents/charter.md',
  '.ai-team/agents//charter.md',
  '.ai-team/agents/nested/rusty/charter.md',
  '.ai-team/agents/./charter.md',
  '.ai-team/agents/../charter.md',
  '.ai-team/agents/rusty\\nested/charter.md',
  '.ai-team/agents/rusty\nnested/charter.md',
  '.ai-team/agents/rusty/charter.md\n',
  '.ai-team/agents/rusty/charter.md\r\n',
];

const unrelated = [
  'README.md',
  '.github/agents/squad.agent.md',
  '.github/scripts/squad-main-guard.mjs',
  '.ai-team-backup/team.md',
  'team-docs-public/guide.md',
  'docs/.ai-team/log/session.md',
  'docs/team-docs/guide.md',
];

for (const status of ['added', 'modified', 'renamed']) {
  for (const [paths, expected] of [
    [curated, false], [blocked, true], [lookalikes, true], [unrelated, false],
  ]) {
    for (const filename of paths) {
      test(`${status}: ${JSON.stringify(filename)} is ${expected ? 'blocked' : 'allowed'}`, () => {
        assert.equal(isForbiddenTeamChange({ filename, status }), expected);
      });
    }
  }
}

for (const filename of [...curated, ...blocked, ...lookalikes, ...unrelated]) {
  test(`removed: ${JSON.stringify(filename)} is allowed`, () => {
    assert.equal(isForbiddenTeamChange({ filename, status: 'removed' }), false);
  });
}

for (const [previous_filename, filename, expected] of [
  ['.ai-team/agents/rusty/charter.md', '.ai-team/agents/rusty/history.md', true],
  ['README.md', '.ai-team/log/session.md', true],
  ['.ai-team/team.md', 'team-docs/team.md', true],
  ['.ai-team/agents/rusty/history.md', '.ai-team/agents/rusty/charter.md', false],
  ['.ai-team/log/session.md', 'docs/session.md', false],
  ['team-docs/team.md', '.ai-team/team.md', false],
]) {
  test(`rename from ${previous_filename} to ${filename} checks the destination`, () => {
    assert.equal(isForbiddenTeamChange({ filename, previous_filename, status: 'renamed' }), expected);
  });
}

test('only byte-unchanged legacy directory renames may migrate runtime history', () => {
  const migration = {
    filename: '.squad/agents/rusty/history.md',
    previous_filename: '.ai-team/agents/rusty/history.md',
    status: 'renamed',
    changes: 0,
  };
  assert.equal(isForbiddenTeamChange(migration), false);
  assert.equal(isForbiddenTeamChange({ ...migration, changes: 1 }), true);
  assert.equal(isForbiddenTeamChange({ ...migration, changes: undefined }), true);
  assert.equal(isForbiddenTeamChange({ ...migration, status: 'added' }), true);
  assert.equal(isForbiddenTeamChange({
    ...migration, previous_filename: '.ai-team/agents/linus/history.md',
  }), true);
});

test('workflow imports the shared policy and checks every page of PR files', async () => {
  const workflow = await readFile(new URL('../workflows/squad-main-guard.yml', import.meta.url), 'utf8');
  const script = workflow.split('          script: |\n')[1].replace(/^ {12}/gm, '');
  const run = new (Object.getPrototypeOf(async () => {}).constructor)(
    'require', 'process', 'github', 'context', 'core', script,
  );
  const files = Array.from({ length: 100 }, () => ({
    filename: '.squad/team.md', status: 'modified',
  }));
  files.push({ filename: '.squad/log/session.md', status: 'added' });
  const pages = [];
  let failure;
  await run(
    createRequire(import.meta.url),
    { env: { GITHUB_WORKSPACE: fileURLToPath(new URL('../..', import.meta.url)) } },
    { rest: { pulls: { listFiles: async ({ page, per_page }) => {
      pages.push(page);
      return { data: files.slice((page - 1) * per_page, page * per_page) };
    } } } },
    { repo: { owner: 'owner', repo: 'repo' }, payload: { pull_request: { number: 24 } } },
    { setFailed: message => { failure = message; }, info: () => assert.fail('must block runtime state') },
  );
  assert.deepEqual(pages, [1, 2]);
  assert.ok(failure.includes('`.squad/log/session.md`'));
  assert.ok(!failure.includes('- `.squad/team.md`'));
});

test('label sync routes all specialist members without assigning support identities', async () => {
  const workflow = await readFile(new URL('../workflows/sync-squad-labels.yml', import.meta.url), 'utf8');
  const script = workflow.split('          script: |\n')[1].replace(/^ {12}/gm, '');
  const run = new (Object.getPrototypeOf(async () => {}).constructor)(
    'require', 'github', 'context', 'core', script,
  );
  const labels = [];
  await run(
    createRequire(import.meta.url),
    { rest: { issues: {
      getLabel: async () => { throw Object.assign(new Error('missing label'), { status: 404 }); },
      createLabel: async label => { labels.push(label.name); },
    } } },
    { repo: { owner: 'owner', repo: 'repo' } },
    { info: () => {} },
  );
  const roster = await readFile(new URL('../../.squad/team.md', import.meta.url), 'utf8');
  const table = roster.replace(/\r\n/g, '\n').split('## Members\n')[1].split('\n## ')[0];
  const names = table.split('\n')
    .filter(line => line.startsWith('|') && !line.includes('---') && !line.includes('Name'))
    .map(line => line.split('|')[1].trim().toLowerCase());
  assert.ok(names.length > 0, 'specialist roster must not be empty');
  assert.deepEqual(labels.filter(label => label.startsWith('squad:')).sort(),
    names.map(name => `squad:${name}`).sort());
  for (const support of ['scribe', 'ralph', 'rai', 'fact-checker']) {
    assert.ok(!labels.includes(`squad:${support}`), `${support} is not an issue-routing destination`);
  }
});

test('preview uses canonical validation without rejecting curated Squad configuration', async () => {
  const workflow = await readFile(new URL('../workflows/squad-preview.yml', import.meta.url), 'utf8');
  assert.ok(workflow.includes('npm run validate'));
  assert.ok(!workflow.includes('git ls-files --error-unmatch .squad/'),
    'curated team configuration and migrated history are intentionally tracked');
});

test('active casting members and assignment snapshots respect the universe policy', async () => {
  const root = new URL('../../.squad/casting/', import.meta.url);
  const [policy, registry, history] = await Promise.all(
    ['policy', 'registry', 'history'].map(async name =>
      JSON.parse(await readFile(new URL(`${name}.json`, root), 'utf8'))),
  );
  for (const [id, member] of Object.entries(registry.agents)) {
    if (member.status === 'active') {
      assert.ok(policy.allowlist_universes.includes(member.universe), `${id}: unsupported universe`);
    }
  }
  for (const snapshot of Object.values(history.assignment_cast_snapshots)) {
    assert.ok(policy.allowlist_universes.includes(snapshot.universe), 'snapshot universe must be allowed');
    assert.equal(new Set(snapshot.agents).size, snapshot.agents.length);
    for (const id of snapshot.agents) {
      assert.ok(registry.agents[id], `snapshot references unknown agent ${id}`);
      assert.equal(registry.agents[id].universe, snapshot.universe, `${id}: assignment universe differs`);
    }
  }
});

test('area ownership uses active members and accepts object or string labels', () => {
  const members = ['Danny', 'Basher', 'Linus', 'Virgil'].map(name => ({ name, active: true }));
  for (const [area, owner] of [
    ['scoring', 'Danny'], ['evidence', 'Danny'], ['host-compat', 'Danny'],
    ['analysis', 'Danny'], ['tokens', 'Danny'], ['gepa', 'Danny'],
    ['skill', 'Basher'], ['docs', 'Basher'], ['site', 'Linus'],
    ['action', 'Virgil'], ['release', 'Virgil'],
  ]) {
    for (const label of [`area:${area}`, { name: `area:${area}` }]) {
      assert.equal(routeArea([label], members).member.name, owner, area);
    }
  }
  assert.equal(routeArea(['area:unknown'], members), null);
  assert.match(routeArea(['area:release'], members.filter(m => m.name !== 'Virgil')).error, /Virgil.*not active/);
  assert.match(routeArea(['area:release'], members.map(m => ({ ...m, active: false }))).error, /Virgil.*not active/);
  assert.match(routeArea(['area:site', 'area:release'], members).error, /Conflicting area owners/);
});

async function runRoutingWorkflow(workflowName, issues, { roster, copilot = false } = {}) {
  const workflow = await readFile(new URL(`../workflows/squad-${workflowName}.yml`, import.meta.url), 'utf8');
  const script = workflow.split('          script: |\n')[1].split('\n      # Copilot auto-assign step')[0]
    .replace(/^ {12}/gm, '');
  const run = new (Object.getPrototypeOf(async () => {}).constructor)(
    'require', 'process', 'github', 'context', 'core', script,
  );
  const actualRequire = createRequire(import.meta.url);
  let team = roster ?? await readFile(new URL('../../.squad/team.md', import.meta.url), 'utf8');
  if (workflowName === 'heartbeat') team += '\nRalph 🔄\n';
  if (copilot) team += '\n🤖 Coding Agent\n<!-- copilot-auto-assign: true -->\n';
  const mockRequire = name => name === 'fs' ? {
    existsSync: path => path === '.squad/team.md',
    readFileSync: () => team,
  } : actualRequire(name);
  const added = [];
  const comments = [];
  const warnings = [];
  const assignments = [];
  const github = { rest: {
    issues: {
      listForRepo: async ({ labels }) => ({ data: labels === 'squad' ? issues : [] }),
      addLabels: async ({ issue_number, labels }) => added.push({ issue_number, labels }),
      createComment: async ({ issue_number, body }) => comments.push({ issue_number, body }),
      addAssignees: async args => assignments.push(args),
    },
    pulls: { list: async () => ({ data: [] }) },
  } };
  await run(
    mockRequire,
    { env: { GITHUB_WORKSPACE: fileURLToPath(new URL('../..', import.meta.url)) } },
    github,
    { repo: { owner: 'owner', repo: 'repo' }, payload: { issue: issues[0] } },
    { info: () => {}, warning: message => warnings.push(message) },
  );
  return { added, comments, warnings, assignments };
}

for (const workflow of ['triage', 'heartbeat']) {
  test(`${workflow} routes area ownership before keywords and preserves explicit assignments`, async () => {
    for (const [area, title, owner] of [
      ['scoring', 'Scoring threshold', 'danny'],
      ['release', 'Fix release pipeline', 'virgil'],
      ['site', 'Fix page', 'linus'],
      ['skill', 'Fix documentation', 'basher'],
    ]) {
      const issue = { number: 12, title, labels: ['squad', { name: `area:${area}` }] };
      const result = await runRoutingWorkflow(workflow, [issue], { copilot: true });
      assert.deepEqual(result.added[0].labels, [`squad:${owner}`]);
      assert.match(result.comments[0].body, new RegExp(`Area ownership: area:${area}`));
      assert.equal(result.assignments.length, 0);
    }
    for (const labels of [['squad', 'area:unknown'], ['squad']]) {
      const result = await runRoutingWorkflow(workflow, [{ number: 13, title: 'Fix bug', labels }]);
      assert.deepEqual(result.added[0].labels, ['squad:livingston']);
    }
    if (workflow === 'triage') {
      const result = await runRoutingWorkflow(workflow, [{
        number: 16, title: 'Bug fix', labels: ['squad', 'area:unknown'],
      }], { copilot: true });
      assert.deepEqual(result.added[0].labels, ['squad:copilot']);
      assert.equal(result.assignments.length, 1);
    }
    for (const label of ['squad:basher', { name: 'squad:copilot' }]) {
      const result = await runRoutingWorkflow(workflow, [{
        number: 14, title: 'Fix bug', labels: ['squad', label, 'area:release'],
      }]);
      assert.deepEqual(result.added, []);
      assert.deepEqual(result.comments, []);
    }
  });

  test(`${workflow} warns and routes missing or inactive area owners to Lead`, async () => {
    const roster = await readFile(new URL('../../.squad/team.md', import.meta.url), 'utf8');
    for (const team of [
      roster.replace(/^.*\| Virgil \|.*\n/m, ''),
      roster.replace(/(\| Virgil \|.*\| )✅ Active( \|)/, '$1Inactive$2'),
    ]) {
      const result = await runRoutingWorkflow(workflow, [{
        number: 15, title: 'Fix bug', labels: ['squad', 'area:release'],
      }], { roster: team, copilot: true });
      assert.deepEqual(result.added[0].labels, ['squad:rusty']);
      assert.match(result.warnings[0], /Virgil.*not active/);
      assert.match(result.comments[0].body, /Virgil.*not active/);
      assert.equal(result.assignments.length, 0);
    }
  });

  test(`${workflow} sends conflicting area owners to Lead with a warning`, async () => {
    const result = await runRoutingWorkflow(workflow, [{
      number: 17, title: 'Fix bug', labels: ['squad', 'area:site', 'area:release'],
    }], { copilot: true });
    assert.deepEqual(result.added[0].labels, ['squad:rusty']);
    assert.match(result.warnings[0], /Conflicting area owners/);
    assert.match(result.comments[0].body, /Conflicting area owners/);
  });
}
