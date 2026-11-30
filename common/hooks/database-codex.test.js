'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { evaluate } = require('./database-codex');

const command = "& 'C:\\Tools With Spaces\\Godot_v4.7.2-stable_win64_console.exe' --headless --quit-after 3 --script res://check.gd";
const diagnostic = "SCRIPT ERROR: Invalid call. Nonexistent function 'missing_method' in base 'Nil'.";

function check(commandText, result, overrides = {}) {
  return evaluate('check-result', {
    hook_event_name: 'PostToolUse',
    tool_name: 'Bash',
    tool_input: { command: commandText },
    tool_response: result,
    ...overrides,
  })?.hookSpecificOutput.additionalContext ?? null;
}

test('reports a direct Godot script diagnostic despite a successful process exit', () => {
  assert.match(check(command, { exit_code: 0, output: diagnostic }), /Godot reported a script error/);
  assert.match(check('godot4 --headless -s res://check.gd', diagnostic), /Godot reported a script error/);
  assert.match(check('godot --headless --check-only --script res://check.gd', {
    exitCode: 1, stderr: 'ERROR: Failed to load script "res://check.gd" with error "Parse error".',
  }), /Godot reported a script error/);
});

test('preserves generic verification failures and ignores unrelated Godot output', () => {
  assert.match(check(command, { exit_code: 1, output: 'ERROR: initialization failed' }), /exited unsuccessfully/);
  assert.match(check('node --test', { exit_code: 1 }), /exited unsuccessfully/);
  assert.equal(check(command, { exit_code: 0, stderr: 'ERROR: Failed to read the root certificate store.', stdout: 'PASS: captured 4 frames.' }), null);
  assert.equal(check('godot --version', diagnostic), null);
  assert.equal(check('godot -- --script', diagnostic), null);
  assert.equal(check('echo godot --script res://check.gd', diagnostic), null);
  assert.equal(check(command, diagnostic, { tool_name: 'apply_patch' }), null);
});

test('reports failed direct research reproduction and verification', () => {
  const run = './experiments/0042-example/reproduce.ps1';
  const verify = "& '.\\experiments\\0042-example\\reproduce.ps1' -Verify";
  assert.match(check(run, { exit_code: 17 }), /exited unsuccessfully/);
  assert.match(check(verify, 'Chunk ID: sample\nWall time: 0.3 seconds\nProcess exited with code 1'), /exited unsuccessfully/);
  assert.equal(check(verify, { exit_code: 0 }), null);
  assert.equal(check(run, { session_id: 123 }), null);
  assert.equal(check('Write-Output ' + run, { exit_code: 1 }), null);
  assert.equal(check(run + ' | Out-Null', { exit_code: 1 }), null);
  assert.equal(check('./other/0042-example/reproduce.ps1', { exit_code: 1 }), null);
});

function runGitSafety(command, overrides = {}) {
  const result = spawnSync(process.execPath, [require.resolve('./database-codex'), 'git-safety'], {
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      tool_name: 'Bash',
      tool_input: { command },
      ...overrides,
    }),
    encoding: 'utf8',
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout ? JSON.parse(result.stdout) : null;
}

test('reports failed direct research runs and preserves successful runs', () => {
  for (const command of [
    'python -B experiments/sound-check/experiment.py --verify',
    'python -X utf8 experiments/example/experiment.py',
    "& python.exe -X utf8 -B '.\\experiments\\input-check\\run.py'",
    "python -B experiments/input-check/run.py --engine 'C:/Tools With Spaces/Godot_console.exe' --verify",
    'python -B experiments/input-check/run.py --engine C:/Tools/Godot_console.exe',
    'node experiments/insert-check/experiment.mjs --verify',
    'node experiments/cycle-ink/run.cjs > experiments/cycle-ink/results.json',
    'node.exe ".\\experiments\\cycle-wml\\experiment.mjs" --verify-sources',
    'python -B -X utf8 experiments/cycle-locale/experiment.py --write-catalog > experiments/cycle-locale/results.json',
    "& 'python.exe' -X utf8 -B 'experiments/cycle-locale/experiment.py'",
  ]) {
    assert.match(check(command, { exit_code: 1 }), /exited unsuccessfully/, command);
    assert.equal(check(command, { exit_code: 0 }), null, command);
    assert.equal(check(command, 'Traceback without a reported exit code'), null, command);
  }
});

test('ignores unrelated or compound shell commands that mention research files', () => {
  for (const command of [
    'echo "python -B experiments/example/experiment.py --verify"',
    'python -B scripts/run.py',
    'python -B experiments/example/run.py --verify && echo done',
    "python -B experiments/input-check/run.py --engine 'C:/Tools/Godot_console.exe' && echo done",
    'node experiments/example/build.mjs',
    'node experiments/cycle-ink/run.cjs | Write-Output',
    'node experiments/cycle-ink/run.cjs > experiments/other-cycle/results.json',
    'node experiments/cycle-ink/run.cjs && false',
    'node experiments/cycle-ink/run.cjs\nfalse',
    'node experiments/cycle-ink/experiment.py',
  ]) {
    assert.equal(check(command, { exit_code: 1 }), null, command);
  }
});

for (const command of [
  'git reset --hard HEAD',
  'git reset"" --hard HEAD',
  'git reset "HEAD" --hard',
  'git clean "subdir" -fd',
  'git branch "feature" -D',
  'git -C . push --force origin database',
  'git -C . push --force-with-lease origin database',
  'git -C . push -f origin database',
  'git -C "C:/work copy/repo" reset --hard HEAD',
  "& git.exe -C 'C:\\work copy\\repo' clean -fd",
  '& git.exe -C "C:\\work copy\\repo\\" reset --hard HEAD',
  'git -C "" -C .. -C "../with; separator" branch -D feature',
]) {
  test(`warns before a destructive Git command: ${command}`, () => {
    const result = runGitSafety(command);
    assert.ok(result, 'expected a Git advisory on stdout');
    assert.equal(result.hookSpecificOutput.hookEventName, 'PreToolUse');
    assert.match(result.hookSpecificOutput.additionalContext, /Potentially destructive Git operation/);
  });
}

test('preserves pass-through for benign commands and quoted text', () => {
  for (const command of [
    'git -C "C:/work copy/repo" status --short',
    'echo "git -C . reset --hard HEAD"',
    'echo "text \\"; git -C . reset --hard HEAD"',
    'git -C "path; git reset --hard HEAD" status',
    '& git.exe -C "path `"; git reset --hard HEAD" status',
    'git -C . push origin "text --force"',
    'git -C reset --hard HEAD',
    'git -c key=value reset --hard HEAD',
  ]) {
    assert.equal(runGitSafety(command), null, command);
  }
});

test('does not interpret a force-like refname as a push flag', () => {
  for (const command of [
    'git push origin feature--force',
    'git -C . push origin feature--force',
  ]) {
    assert.equal(runGitSafety(command), null, command);
  }
});

test('preserves pass-through outside Git safety PreToolUse events', () => {
  const command = 'git -C . reset --hard HEAD';
  assert.equal(runGitSafety(command, { hook_event_name: 'PostToolUse' }), null);
  assert.equal(runGitSafety(command, { tool_name: 'apply_patch' }), null);
});
