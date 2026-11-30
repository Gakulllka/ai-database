#!/usr/bin/env node
// Database-managed Codex lifecycle dispatcher. Hook input is data only.
'use strict';

const MAX_INPUT_BYTES = 2 * 1024 * 1024;
const gitCommand = /^\s*(?:&\s+)?git(?:\.exe)?\s+/i;
const gitDirectoryOptions = /^(?:-C[ \t]+\S+[ \t]+)+/;
const shellQuotes = /'(?:[^']|'')*'|"(?:\\.|[^"\\])*"/g;
const powerShellQuotes = /'(?:[^']|'')*'|"(?:`.|""|[^"`])*"/g;
const powerShellGitDirectory = /^[ \t]*&[ \t]+git(?:\.exe)?[ \t]+-C(?=[ \t])/i;
const forcedPush = /^push\b[^\r\n]*\s(?:--force(?:\b|=)|-f(?:\s|$))/i;
const destructiveGit = /^(?:reset\s+--hard\b|clean\s+-[dfx]*f[dfx]*\b|branch\s+-D\b)/;
const verification = /\b(?:npm|pnpm|yarn|bun)\s+(?:(?:run|exec)\s+)?(?:test|lint|typecheck|build|check)\b|\b(?:pytest|cargo\s+test|go\s+test|dotnet\s+test|node\s+--test|git\s+diff\s+--check)\b/;
const experimentReplay = /^[ \t]*(?:&[ \t]+)?(["']?)(?:\.[\\/])?experiments[\\/][a-z0-9-]+[\\/]reproduce\.ps1\1(?:[ \t]+-Verify)?[ \t]*$/i;
const experimentPath = String.raw`(?<scriptQuote>["']?)(?:\.[\\/])?experiments[\\/](?<cycle>[a-z0-9-]+)[\\/]`;
const experimentOutput = String.raw`(?:[ \t]*>[ \t]*(?<outputQuote>["']?)(?:\.[\\/])?experiments[\\/]\k<cycle>[\\/]results\.(?:json|md)\k<outputQuote>)?[ \t]*$`;
const pythonExperiment = new RegExp(
  String.raw`^[ \t]*(?:&[ \t]+)?(?<pythonQuote>["']?)python(?:3)?(?:\.exe)?\k<pythonQuote>[ \t]+(?:(?:-B|-X[ \t]+utf8)[ \t]+)*`
  + experimentPath + String.raw`(?:experiment|run)\.py\k<scriptQuote>(?:[ \t]+--engine[ \t]+(?:"[^"\r\n]+\.exe"|'[^'\r\n]+\.exe'|[^ \t\r\n"';&|<>]+\.exe))?(?:[ \t]+(?:--verify|--write-catalog))?`
  + experimentOutput, 'i');
const nodeExperiment = new RegExp(
  String.raw`^[ \t]*(?:&[ \t]+)?(?<nodeQuote>["']?)node(?:\.exe)?\k<nodeQuote>[ \t]+` + experimentPath
  + String.raw`(?:experiment\.mjs|run\.cjs)\k<scriptQuote>(?:[ \t]+(?:--verify|--verify-sources))?` + experimentOutput, 'i');
const directTest = /^\s*(?:&\s+)?(?:(?:npm|pnpm|yarn|bun)(?:\.cmd|\.exe)?\s+(?:run\s+)?test|pytest|cargo\s+test|go\s+test|dotnet\s+test|node\s+--test)\b/i;
const directExecutable = /^\s*(?:&\s+)?(?:"([^"\r\n]+)"|'([^'\r\n]+)'|([^ \t\r\n]+))[ \t]+([^\r\n]*)/;
const godotExecutable = /^godot(?:4|_v[\w.-]+)?(?:[-_]console)?(?:\.exe)?$/i;
const godotScriptFlag = /(?:^|[ \t])(?:--script|-s|--check-only)(?=[ \t]|$)/;
const godotScriptError = /^(?:SCRIPT ERROR:[ \t]+\S|ERROR:[ \t]+Failed to load script[ \t]+["']?[^"\r\n']+\.gd["']?[ \t])/m;
const secret = /(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{45,}|(?:sk-(?:proj-)?|sk-ant-api\d{2}-)[A-Za-z0-9_-]{30,}|AKIA[A-Z0-9]{16}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----)/;

function context(event, message) {
  return { hookSpecificOutput: { hookEventName: event, additionalContext: message } };
}

function addedLines(patch) {
  if (!patch.startsWith('*** Begin Patch')) return [];
  const added = [];
  let file = '';
  for (const line of patch.split(/\r?\n/)) {
    const start = /^\*\*\* (?:(?:Add|Update) File:|Move to:) (.+)$/.exec(line);
    if (start) {
      file = start[1];
    } else if (line.startsWith('*** ')) {
      file = '';
    } else if (file && line.startsWith('+')) {
      added.push({ file, line: line.slice(1) });
    }
  }
  return added;
}

function outputExitCode(result) {
  if (result && Number.isInteger(result.exit_code)) return result.exit_code;
  if (result && Number.isInteger(result.exitCode)) return result.exitCode;
  if (typeof result !== 'string') return null;
  const chunk = /^Chunk ID:[^\r\n]*\r?\nWall time:[^\r\n]*\r?\nProcess exited with code (\d+)\b/.exec(result);
  return chunk ? Number(chunk[1]) : null;
}

function isGodotScriptCommand(command) {
  const direct = directExecutable.exec(command);
  if (!direct) return false;
  const [, doubleQuoted, singleQuoted, bare, args] = direct;
  const file = (doubleQuoted ?? singleQuoted ?? bare).split(/[\\/]/).at(-1);
  const godotArgs = args.split(/(?:^|[ \t])(?:--(?:[ \t]|$)|&&|\|\||[|;])/)[0];
  return godotExecutable.test(file) && godotScriptFlag.test(godotArgs);
}

function hasGodotScriptError(result) {
  if (typeof result === 'string') return godotScriptError.test(result);
  return ['output', 'stdout', 'stderr'].some(key =>
    typeof result?.[key] === 'string' && godotScriptError.test(result[key]));
}

const failedTestSummaries = [
  /^(#|\u2139\uFE0F?) tests \d+\r?\n\1 suites \d+\r?\n\1 pass \d+\r?\n\1 fail [1-9]\d*[ \t]*\r?$/m,
  /^=+ [^\r\n]*\b[1-9]\d* (?:failed|errors?)\b[^\r\n]* in \d+(?:\.\d+)?s =+\r?$/m,
  /^test result: FAILED\. \d+ passed; [1-9]\d* failed;/m,
  /^FAIL\t\S+\t(?:\d+(?:\.\d+)?s|\[build failed\])[ \t]*\r?$/m,
];

function evaluate(action, payload) {
  if (!payload || typeof payload !== 'object') return null;
  const command = payload.tool_input?.command;
  if (typeof command !== 'string') return null;

  if (action === 'git-safety' && payload.hook_event_name === 'PreToolUse' && payload.tool_name === 'Bash') {
    // Keep a token for each quoted argument while ignoring its contents.
    // PowerShell treats a final backslash inside a quoted path literally.
    const quotes = powerShellGitDirectory.test(command) ? powerShellQuotes : shellQuotes;
    const masked = command.replace(quotes, '""');
    const risky = masked.split(/\r?\n|;|&&|\|\|/).some(segment => {
      const match = gitCommand.exec(segment);
      const args = match ? segment.slice(match[0].length)
        .replace(gitDirectoryOptions, '').replaceAll('""', ' ').trimStart() : '';
      return forcedPush.test(args) || destructiveGit.test(args);
    });
    if (risky) {
      return context('PreToolUse', 'Potentially destructive Git operation. Verify the exact repository and target, preserve unrelated work, and confirm the requested scope before executing.');
    }
  }

  if (action === 'patch-check' && payload.tool_name === 'apply_patch') {
    const lines = addedLines(command);
    if (payload.hook_event_name === 'PreToolUse' && lines.some(({ line }) => secret.test(line))) {
      return context('PreToolUse', 'The patch contains text resembling a credential or private key. Review the new lines before applying or publishing this change.');
    }
    if (payload.hook_event_name === 'PostToolUse') {
      if (lines.some(({ line }) => /^(?:<{7}|\|{7}|>{7})(?:\s|$)/.test(line))) {
        return context('PostToolUse', 'The patch adds a marker resembling a Git merge conflict. Check the affected text before delivery.');
      }
      if (lines.some(({ file, line }) => /\.(?:[cm]?[jt]sx?)$/i.test(file) &&
        /^\s*(?:debugger\s*;?\s*$|console\.(?:debug|log)\s*\()/.test(line))) {
        return context('PostToolUse', 'The patch adds a debugger statement or console diagnostic. Check whether the project intends to keep it.');
      }
    }
  }

  if (action === 'check-result' && payload.hook_event_name === 'PostToolUse' && payload.tool_name === 'Bash') {
    const result = payload.tool_response;
    const godotScript = isGodotScriptCommand(command);
    if (godotScript && hasGodotScriptError(result)) {
      return context('PostToolUse', 'Godot reported a script error. A bounded run can exit with code 0 after this error. Check the failing line, the expected completion marker and the new artifacts before reporting success.');
    }
    const researchRun = experimentReplay.test(command) || pythonExperiment.test(command) || nodeExperiment.test(command);
    if (!godotScript && !verification.test(command) && !researchRun) return null;
    const exitCode = outputExitCode(result);
    if (exitCode !== null && exitCode !== 0) {
      return context('PostToolUse', 'A verification command exited unsuccessfully. Check its result and distinguish a change regression from an environment failure before reporting delivery.');
    }
    // Some Codex executors supply only raw stdout to PostToolUse.
    if (exitCode === null && directTest.test(command) && typeof result === 'string' && failedTestSummaries.some(pattern => pattern.test(result))) {
      return context('PostToolUse', 'A test summary reports failures. Check its result and distinguish a change regression from an environment failure before reporting delivery.');
    }
  }

  return null;
}

async function main() {
  let size = 0;
  const chunks = [];
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > MAX_INPUT_BYTES) return;
    chunks.push(chunk);
  }
  let payload;
  try {
    payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return;
  }
  const output = evaluate(process.argv[2], payload);
  if (output) process.stdout.write(JSON.stringify(output) + '\n');
}

if (require.main === module) {
  main().catch(() => { process.exitCode = 1; });
}
module.exports = { evaluate };
