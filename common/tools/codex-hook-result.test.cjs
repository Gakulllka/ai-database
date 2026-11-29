'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { spawnSync } = require('node:child_process');
const { join } = require('node:path');

const dispatcher = join(__dirname, '..', 'hooks', 'database-codex.js');

function runHook(command, toolResponse, toolName = 'Bash') {
  const result = spawnSync(process.execPath, [dispatcher, 'check-result'], {
    input: JSON.stringify({
      hook_event_name: 'PostToolUse',
      tool_name: toolName,
      tool_input: { command },
      tool_response: toolResponse
    }),
    encoding: 'utf8'
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout ? JSON.parse(result.stdout) : null;
}

test('a failed Python experiment reports a verification failure', () => {
  const commands = [
    'python -X utf8 experiments/0026-example/experiment.py',
    '& python.exe -X utf8 ".\\experiments\\0026-example\\experiment.py"',
    "python3 'experiments/generated-room/experiment.py'"
  ];
  for (const command of commands) {
    const result = runHook(command, { exit_code: 1 });
    assert.equal(result.hookSpecificOutput.hookEventName, 'PostToolUse');
    assert.match(result.hookSpecificOutput.additionalContext, /exited unsuccessfully/);
  }
  const result = runHook(commands[0], 'Chunk ID: 123\nWall time: 0.5 seconds\nProcess exited with code 1\nOutput:\nAssertionError');
  assert.match(result.hookSpecificOutput.additionalContext, /exited unsuccessfully/);
});

test('the experiment check ignores successful, unrelated, and unverified executions', () => {
  const command = 'python -X utf8 experiments/0026-example/experiment.py';
  assert.equal(runHook(command, { exit_code: 0 }), null);
  assert.equal(runHook(command, 'Some fixture contains the word AssertionError'), null);
  assert.equal(runHook(command, { exit_code: 1 }, 'apply_patch'), null);
  assert.equal(runHook('echo ' + command, { exit_code: 1 }), null);
  assert.equal(runHook(command + ' && another-program', { exit_code: 1 }), null);
  assert.equal(runHook(command + '"', { exit_code: 1 }), null);
  assert.equal(runHook('python3 scripts/experiment.py', { exit_code: 1 }), null);
  assert.equal(runHook('python -X utf8 experiments/0026-example/experiment.py.bak', { exit_code: 1 }), null);
});

test('existing test-summary processing still reports failed tests', () => {
  const summary = '# tests 2\n# suites 0\n# pass 1\n# fail 1\n';
  assert.match(runHook('node --test', summary).hookSpecificOutput.additionalContext, /summary reports failures/);
});
