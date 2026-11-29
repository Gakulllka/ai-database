'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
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
