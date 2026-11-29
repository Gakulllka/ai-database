import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import radar from '../scripts/evolution/github-radar.js';

const now = '2026-11-29T18:04:00.000Z';
const temp = fs.realpathSync(os.tmpdir());

function fixture(t) {
  const root = fs.mkdtempSync(path.join(temp, 'database-radar-test-'));
  t.after(() => {
    const real = fs.realpathSync(root);
    assert.equal(path.dirname(real), temp);
    assert.ok(path.basename(real).startsWith('database-radar-test-'));
    fs.rmSync(real, { recursive: true });
  });
  const write = (relative, data) => {
    const file = path.join(root, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
  };
  write('common/catalog.json', JSON.stringify({ packs: [{ id: 'common' }, { id: 'studio' }] }));
  write('common/pack.json', '{}');
  write('studio/pack.json', '{}');
  return { root, write };
}

function publicRepository(id, name, description) {
  return { id, full_name: `synthetic/${name}`, description, stargazers_count: 20,
    private: false, archived: false, fork: false };
}

function refresh(root, items) {
  const config = radar.resolveRadarConfig({}, now);
  return radar.createReport({ root, config, now, refresh: true,
    fetchImpl: async () => new Response(JSON.stringify({ incomplete_results: false, items })) });
}

test('radar shortlists native roles with existing skills and Markdown agent guidance', async t => {
  const { root, write } = fixture(t);
  const role = 'studio/codex-agents/dock-inspector.toml';
  const legacy = 'common/agents/lantern-guide.md';
  const skill = 'common/skills/harbor-map/SKILL.md';
  const description = 'Inspects quay fixtures and marks "safe" approaches.';
  write(role, ['\uFEFF# Studio role', 'name = "dock-inspector"',
    `description = ${JSON.stringify(description)} # Summarize the role`, '',
    'developer_instructions = """', '# instructiononly', '"""', ''].join('\r\n'));
  write(legacy, '# Lantern guide\n\nReview fog signals and evening lanterns.\n');
  write(skill, '---\nname: harbor-map\ndescription: Draw survey maps of harbor contours.\n---\n');
  write('studio/codex-agents/nested/not-a-role.toml', 'not a direct role');
  write('unlisted/codex-agents/outside.toml', 'not in the catalog');
  const report = await refresh(root, [
    publicRepository(1, 'dock-inspector', description),
    publicRepository(2, 'lantern-guide', 'Review fog signals and evening lanterns.'),
    publicRepository(3, 'harbor-map', 'Draw survey maps of harbor contours.'),
    publicRepository(4, 'instructiononly', 'instructiononly'),
  ]);

  assert.equal(report.complete, true);
  assert.deepEqual(report.inventory.agents.map(agent => agent.path).sort(), [legacy, role]);
  assert.deepEqual(report.inventory.agents.find(agent => agent.path === role), {
    kind: 'agents', path: role, name: 'dock-inspector', description, title: '', boundedTextSample: false,
  });
  for (const [id, expectedPath] of [[1, role], [2, legacy], [3, skill]]) {
    const candidate = report.candidates.find(item => item.repoId === id);
    assert.ok(candidate.lexicalMatches.matches.some(match => match.path === expectedPath));
  }
  assert.deepEqual(report.candidates.find(item => item.repoId === 4).lexicalMatches.matches, []);
  assert.equal(report.persistedSnapshot.candidates.length, 4);
});

test('radar marks unsupported native role metadata as incomplete', async t => {
  const { root, write } = fixture(t);
  const bodyLookalike = 'studio/codex-agents/body-lookalike.toml';
  const unsupported = 'studio/codex-agents/unsupported.toml';
  write(bodyLookalike, 'developer_instructions = """\nname = "body-lookalike"\ndescription = "Only in the body."\n"""\n');
  write(unsupported, "name = 'unsupported'\ndescription = 'An unsupported header string.'\n");
  const report = await refresh(root, []);
  assert.equal(report.complete, false);
  assert.deepEqual(report.inventory.agents, []);
  assert.deepEqual(report.errors.sort((left, right) => left.path.localeCompare(right.path)), [
    { code: 'INVALID_METADATA', path: bodyLookalike, stage: 'inventory' },
    { code: 'INVALID_METADATA', path: unsupported, stage: 'inventory' },
  ]);
  assert.equal(report.persistedSnapshot, null);
});

test('native role files count toward the shared inventory limit', t => {
  const { root, write } = fixture(t);
  write('common/skills/chart/SKILL.md', '---\nname: chart\ndescription: Draw a chart.\n---\n');
  write('studio/codex-agents/chart.toml', 'name = "chart"\ndescription = "Read a chart."\n');
  const config = radar.resolveRadarConfig({ radar: { maxInventoryFiles: 1 } }, now);
  const inventory = radar.collectInventory(root, config);
  assert.equal(inventory.complete, false);
  assert.equal(inventory.scannedFiles, 1);
  assert.deepEqual(inventory.errors, [{ code: 'INVENTORY_LIMIT', path: 'studio/codex-agents' }]);
});
