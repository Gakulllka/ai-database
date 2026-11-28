import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const installer = fileURLToPath(new URL('database.mjs', import.meta.url));
const temp = fs.realpathSync(os.tmpdir());

function command(program, args, cwd, expected = 0) {
  const result = spawnSync(program, args, { cwd, encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, expected, result.stdout + result.stderr);
  return result.stdout || result.stderr;
}

function write(directory, relative, body) {
  const fullPath = path.join(directory, relative);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, body);
}

function removeFixture(directory) {
  const resolved = fs.realpathSync(directory);
  assert.equal(path.dirname(resolved), temp);
  assert.ok(path.basename(resolved).startsWith('database-onboarding-test-'));
  fs.rmSync(resolved, { recursive: true });
}

function setupFixture(checkout) {
  const names = ['common', 'godot', '1c', 'development'];
  const packs = names.map(id => ({ id, title: id, description: id }));
  const skills = names.map(pack => ({ id: pack + '-example', pack, topic: 'example', description: 'An example' }));
  for (const { id, pack } of skills) {
    const mounts = [{ from: 'skills', to: 'skills' }, { from: 'codex-agents', to: 'codex-agents' }];
    if (pack !== 'development') {
      mounts.push({ from: 'agents', to: 'agents' });
      write(checkout, `${pack}/agents/${pack}-guidance.md`, `# ${pack} role guidance\r\n`);
    }
    if (pack === 'development') mounts.push({ from: 'docs', to: 'docs' });
    write(checkout, `${pack}/pack.json`, JSON.stringify({
      schemaVersion: 1, id: pack, dependsOn: pack === 'common' ? [] : ['common'],
      skills: [id], mounts,
    }));
    write(checkout, `${pack}/skills/${id}/SKILL.md`,
      `---\nname: ${id}\ndescription: An example\n---\n\nSee [the notes](references/notes.md).\n`);
    write(checkout, `${pack}/skills/${id}/references/notes.md`, 'Reference\n');
  }
  write(checkout, 'common/codex-agents/example-planner.toml',
    'name = "example-planner"\ndescription = "Plan changes"\nsandbox_mode = "read-only"\n'
    + 'developer_instructions = "Read .database/library/common/agents/common-guidance.md first."\n');
  for (const pack of ['godot', '1c']) {
    write(checkout, `${pack}/codex-agents/${pack}-reviewer.toml`,
      `name = "${pack}-reviewer"\ndescription = "Review ${pack} changes"\n`
      + `developer_instructions = "Read .database/library/${pack}/agents/${pack}-guidance.md first."\n`);
  }
  write(checkout, 'development/codex-agents/example-reviewer.toml',
    'name = "example-reviewer"\ndescription = "Review changes"\nsandbox_mode = "read-only"\n'
    + 'developer_instructions = "Read .database/library/development/docs/review-guide.md first."\n');
  write(checkout, 'development/codex-agents/example-builder.toml',
    'name = "example-builder"\ndescription = "Check builds"\nsandbox_mode = "workspace-write"\n'
    + 'developer_instructions = "Read the build log."\n');
  write(checkout, 'development/docs/review-guide.md', 'Check the observed behavior.\n');
  write(checkout, 'common/catalog.json', JSON.stringify({ schemaVersion: 1, packs, skills }));
  write(checkout, 'common/templates/AGENTS.md', 'Use the catalog.\n');
  write(checkout, 'common/tools/database.mjs', fs.readFileSync(installer));
  command('git', ['init', '-q'], checkout);
  command('git', ['add', '.'], checkout);
  command('git', ['-c', 'user.name=Database Test', '-c', 'user.email=database-test@example.invalid', 'commit', '-qm', 'Fixture'], checkout);
}

test('setup validates and records its own checkout under inherited Git routing', () => {
  const directory = fs.mkdtempSync(path.join(temp, 'database-onboarding-test-'));
  try {
    const checkout = path.join(directory, 'source');
    const caller = path.join(directory, 'hook caller');
    const linkedCheckout = path.join(directory, 'linked source');
    const target = name => {
      const project = path.join(directory, name);
      fs.mkdirSync(project);
      return project;
    };
    setupFixture(checkout);
    const revision = command('git', ['rev-parse', 'HEAD'], checkout).trim();
    write(caller, 'caller.txt', 'Different repository\n');
    command('git', ['init', '-q'], caller);
    command('git', ['add', '.'], caller);
    command('git', ['-c', 'user.name=Database Test', '-c', 'user.email=database-test@example.invalid', 'commit', '-qm', 'Caller'], caller);
    const callerRevision = command('git', ['rev-parse', 'HEAD'], caller).trim();
    assert.notEqual(callerRevision, revision);
    const callerGit = path.join(caller, '.git');
    const routing = {
      GIT_DIR: callerGit,
      GIT_WORK_TREE: caller,
      GIT_COMMON_DIR: callerGit,
      GIT_INDEX_FILE: path.join(callerGit, 'index'),
      GIT_OBJECT_DIRECTORY: path.join(callerGit, 'objects'),
    };
    const withGitConfig = (key, value) => {
      const index = Number(process.env.GIT_CONFIG_COUNT ?? 0);
      return {
        GIT_CONFIG_COUNT: String(index + 1),
        [`GIT_CONFIG_KEY_${index}`]: key,
        [`GIT_CONFIG_VALUE_${index}`]: value,
      };
    };
    const setup = (source, project, settings = {}) => spawnSync(process.execPath,
      [path.join(source, 'common/tools/database.mjs'), 'setup', '--project', project], {
        cwd: caller, env: { ...process.env, ...settings }, encoding: 'utf8', windowsHide: true,
      });
    const assertRevision = (source, project, settings) => {
      const result = setup(source, project, settings);
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.equal(JSON.parse(result.stdout).revision, revision);
      const state = JSON.parse(fs.readFileSync(path.join(project, '.database/state.json'), 'utf8'));
      assert.equal(state.packs.common, revision);
    };
    assertRevision(checkout, target('normal target'));
    assertRevision(checkout, target('routed target'), { ...routing, ...withGitConfig('core.longpaths', 'true') });
    const mixedCaseCheckout = path.join(directory, 'SoUrCe');
    if (process.platform === 'win32' && fs.existsSync(mixedCaseCheckout)) {
      assertRevision(mixedCaseCheckout, target('mixed-case target'), routing);
    }

    command('git', ['worktree', 'add', '--detach', linkedCheckout, revision], checkout);
    assert.ok(fs.statSync(path.join(linkedCheckout, '.git')).isFile());
    assertRevision(linkedCheckout, target('linked target'), routing);

    const skill = 'common/skills/common-example/SKILL.md';
    fs.appendFileSync(path.join(checkout, skill), '\nUncommitted fixture\n');
    const dirtyTarget = target('dirty target');
    const rejected = setup(checkout, dirtyTarget, routing);
    assert.equal(rejected.status, 1, rejected.stdout + rejected.stderr);
    assert.match(rejected.stderr, /Setup requires a clean Database checkout/);
    assert.deepEqual(fs.readdirSync(dirtyTarget), []);

    const foreignTarget = target('foreign worktree target');
    const foreign = setup(checkout, foreignTarget, withGitConfig('core.worktree', caller));
    assert.equal(foreign.status, 1, foreign.stdout + foreign.stderr);
    assert.match(foreign.stderr, /The Database source must be the root of its Git checkout|Setup requires a clean Database checkout/);
    assert.deepEqual(fs.readdirSync(foreignTarget), []);

    const nestedCheckout = path.join(caller, 'nested source');
    fs.cpSync(path.join(linkedCheckout, 'common'), path.join(nestedCheckout, 'common'), { recursive: true });
    command('git', ['add', '.'], caller);
    command('git', ['-c', 'user.name=Database Test', '-c', 'user.email=database-test@example.invalid', 'commit', '-qm', 'Nested source'], caller);
    const nestedTarget = target('nested target');
    const nested = setup(nestedCheckout, nestedTarget);
    assert.equal(nested.status, 1, nested.stdout + nested.stderr);
    assert.match(nested.stderr, /The Database source must be the root of its Git checkout/);
    assert.deepEqual(fs.readdirSync(nestedTarget), []);
  } finally {
    removeFixture(directory);
  }
});

test('setup preserves project guidance and retains installed packs when the goal changes', () => {
  const directory = fs.mkdtempSync(path.join(temp, 'database-onboarding-test-'));
  try {
    const checkout = path.join(directory, 'source');
    const project = path.join(directory, 'existing project');
    setupFixture(checkout);
    write(project, 'AGENTS.md', '# Existing instructions\r\n');
    write(project, 'AGENTS.override.md', '# Active instructions\n');
    write(project, '.agents/skills/common-example/SKILL.md', 'Local custom example\n');
    write(project, 'source.txt', 'Project source\n');
    const cli = (...args) => command(process.execPath, ['common/tools/database.mjs', ...args], checkout);
    assert.match(cli('verify'), /Verified 4 packs, 4 skills/);
    const selected = JSON.parse(cli('setup', '--project', project, '--pack', 'godot'));
    assert.deepEqual(selected.installed, ['common', 'godot']);
    assert.deepEqual(selected.keptLocal, ['.agents/skills/common-example/SKILL.md']);
    const sourceGuidance = new Map(['common', 'godot', '1c'].map(pack => {
      const relative = `${pack}/agents/${pack}-guidance.md`;
      return [`.database/library/${relative}`, fs.readFileSync(path.join(checkout, relative))];
    }));
    for (const [pack, agent] of [['common', 'example-planner'], ['godot', 'godot-reviewer']]) {
      const guidance = `.database/library/${pack}/agents/${pack}-guidance.md`;
      const nativeRole = fs.readFileSync(path.join(project, `.codex/agents/${agent}.toml`), 'utf8');
      assert.ok(nativeRole.includes(guidance));
      assert.deepEqual(fs.readFileSync(path.join(project, guidance)), sourceGuidance.get(guidance));
    }
    assert.deepEqual(fs.readdirSync(path.join(project, '.codex/agents')).sort(),
      ['example-planner.toml', 'godot-reviewer.toml']);
    const original = fs.readFileSync(path.join(project, 'AGENTS.md'));
    const originalState = fs.readFileSync(path.join(project, '.database/state.json'));
    assert.match(original.toString(), /^# Existing instructions\r\n/);
    assert.match(fs.readFileSync(path.join(project, 'AGENTS.override.md'), 'utf8'), /Active instructions[\s\S]+Use the catalog/);

    cli('setup', '--project', project, '--pack', 'godot');
    assert.deepEqual(fs.readFileSync(path.join(project, 'AGENTS.md')), original);
    assert.deepEqual(fs.readFileSync(path.join(project, '.database/state.json')), originalState);

    // Model a sparse checkout by excluding the already installed topic.
    command('git', ['sparse-checkout', 'set', 'common', '1c'], checkout);
    cli('setup', '--project', project, '--pack', '1c');
    assert.deepEqual(Object.keys(JSON.parse(cli('check', '--project', project)).packs), ['common', 'godot', '1c']);
    const oneCReviewer = fs.readFileSync(path.join(project, '.codex/agents/1c-reviewer.toml'), 'utf8');
    assert.ok(oneCReviewer.includes('.database/library/1c/agents/1c-guidance.md'));
    for (const [guidance, source] of sourceGuidance) {
      assert.deepEqual(fs.readFileSync(path.join(project, guidance)), source);
    }
    assert.deepEqual(fs.readdirSync(path.join(project, '.codex/agents')).sort(),
      ['1c-reviewer.toml', 'example-planner.toml', 'godot-reviewer.toml']);
    assert.equal(fs.readFileSync(path.join(project, 'source.txt'), 'utf8'), 'Project source\n');
    const oldRoute = path.join(project, '.agents', 'skills', 'godot-example');
    const target = path.resolve(oldRoute, '../../../.database/library/godot/skills/godot-example/SKILL.md');
    assert.match(fs.readFileSync(target, 'utf8'), /the notes/);
    assert.equal(fs.readFileSync(path.join(path.dirname(target), 'references', 'notes.md'), 'utf8'), 'Reference\n');
    fs.writeFileSync(target, 'Modified tracked file\n');
    const checked = command(process.execPath, ['common/tools/database.mjs', 'check', '--project', project], checkout, 1);
    assert.deepEqual(JSON.parse(checked).changed, ['.database/library/godot/skills/godot-example/SKILL.md']);
  } finally {
    removeFixture(directory);
  }
});

test('check requires one ordered marker pair in the active guidance file', t => {
  const directory = fs.mkdtempSync(path.join(temp, 'database-onboarding-test-'));
  t.after(() => removeFixture(directory));
  const checkout = path.join(directory, 'source');
  const project = path.join(directory, 'existing project');
  setupFixture(checkout);

  const primary = 'AGENTS.md';
  const override = 'AGENTS.override.md';
  const begin = '<!-- database:begin -->';
  const end = '<!-- database:end -->';
  const prefix = '# Local guidance\r\nKeep this instruction.';
  const suffix = '\r\n# Local notes\r\n';
  const block = `${begin}\r\nUse the catalog.\r\n${end}`;
  const cli = (operation, expected = 0) => command(process.execPath,
    ['common/tools/database.mjs', operation, '--project', project], checkout, expected);
  const readProject = relative => fs.readFileSync(path.join(project, relative), 'utf8');
  const check = (expected = 0) => JSON.parse(cli('check', expected));

  write(project, primary, prefix);
  cli('setup');
  const appended = `${prefix}\r\n\r\n${block}\r\n`;
  assert.equal(readProject(primary), appended);
  assert.equal(check().guidance, true);
  const originalState = readProject('.database/state.json');

  const invalid = {
    'reversed markers': `${end}\n${begin}`,
    'repeated begin marker': `${begin}\n${block}`,
    'repeated end marker': `${block}\n${end}`,
    'two marker pairs': `${block}\n${block}`,
    'missing end marker': begin,
    'missing begin marker': end,
    'no markers': prefix,
    'empty file': '',
  };
  for (const relative of [primary, override]) {
    for (const [description, contents] of Object.entries(invalid)) {
      write(project, relative, contents);
      const result = check(1);
      assert.equal(result.guidance, false, `${relative} with ${description}`);
      assert.deepEqual(result.changed, []);
      assert.equal(readProject(relative), contents);
      assert.equal(readProject('.database/state.json'), originalState);
    }
    if (relative === primary) write(project, primary, appended);
  }

  const malformed = invalid['reversed markers'];
  write(project, override, malformed);
  assert.match(cli('setup', 1), /Broken Database markers in AGENTS\.override\.md/);
  assert.equal(readProject(override), malformed);
  assert.equal(readProject(primary), appended);

  const updated = `${prefix}\r\n${block}${suffix}`;
  write(project, override, `${prefix}\r\n${begin}\r\nOld block.\r\n${end}${suffix}`);
  assert.equal(check().guidance, true);
  cli('setup');
  assert.equal(readProject(override), updated);
  write(project, primary, malformed);
  assert.equal(check().guidance, true);
  assert.equal(readProject(primary), malformed);
  assert.equal(readProject(override), updated);

  fs.unlinkSync(path.join(project, override));
  fs.unlinkSync(path.join(project, primary));
  assert.equal(check(1).guidance, false);
  assert.ok(!fs.existsSync(path.join(project, primary)));
});

test('setup installs Codex agents, preserves local agents and tracks retained agents', t => {
  const directory = fs.mkdtempSync(path.join(temp, 'database-onboarding-test-'));
  t.after(() => removeFixture(directory));
  const checkout = path.join(directory, 'source');
  const project = path.join(directory, 'existing project');
  setupFixture(checkout);

  const planner = '.codex/agents/example-planner.toml';
  const reviewer = '.codex/agents/example-reviewer.toml';
  const builder = '.codex/agents/example-builder.toml';
  const reviewGuide = '.database/library/development/docs/review-guide.md';
  const localAgent = 'name = "example-builder"\ndescription = "Project-specific build agent"\n'
    + 'sandbox_mode = "read-only"\nmodel = "fixture-model"\nmodel_reasoning_effort = "low"\n'
    + 'developer_instructions = "Read the project build instructions."\n';
  write(project, builder, localAgent);
  const setup = pack => JSON.parse(command(process.execPath,
    ['common/tools/database.mjs', 'setup', '--project', project, '--pack', pack], checkout));
  const check = (expected = 0) => JSON.parse(command(process.execPath,
    ['common/tools/database.mjs', 'check', '--project', project], checkout, expected));
  const readProject = relative => fs.readFileSync(path.join(project, relative), 'utf8');
  const sourcePlanner = fs.readFileSync(path.join(checkout, 'common/codex-agents/example-planner.toml'), 'utf8');
  const sourceReviewer = fs.readFileSync(path.join(checkout, 'development/codex-agents/example-reviewer.toml'), 'utf8');

  const initial = setup('development');
  assert.deepEqual(initial.installed, ['common', 'development']);
  assert.deepEqual(initial.keptLocal, [builder]);
  const installedPlanner = readProject(planner);
  const installedReviewer = readProject(reviewer);
  assert.equal(installedPlanner, sourcePlanner);
  assert.equal(installedReviewer, sourceReviewer);
  assert.match(installedPlanner, /^name = "example-planner"$/m);
  assert.match(installedReviewer, /^name = "example-reviewer"$/m);
  assert.ok(installedReviewer.includes(reviewGuide));
  assert.equal(readProject(reviewGuide), 'Check the observed behavior.\n');
  assert.equal(readProject(builder), localAgent);

  const originalState = readProject('.database/state.json');
  assert.deepEqual(setup('development').keptLocal, [builder]);
  assert.equal(readProject('.database/state.json'), originalState);
  assert.equal(readProject(planner), sourcePlanner);
  assert.equal(readProject(reviewer), sourceReviewer);
  assert.equal(readProject(builder), localAgent);

  command('git', ['sparse-checkout', 'set', 'common', '1c'], checkout);
  setup('1c');
  const retained = check();
  assert.deepEqual(Object.keys(retained.packs), ['common', 'development', '1c']);
  assert.deepEqual(retained.changed, []);
  assert.deepEqual(retained.keptLocal, [builder]);
  assert.equal(readProject(reviewer), sourceReviewer);
  assert.equal(readProject(builder), localAgent);
  assert.equal(readProject(reviewGuide), 'Check the observed behavior.\n');

  write(project, reviewer, `${sourceReviewer}# Local edit\n`);
  assert.deepEqual(check(1).changed, [reviewer]);
});
