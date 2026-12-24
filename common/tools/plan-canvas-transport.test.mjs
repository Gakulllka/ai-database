import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rmdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../scripts/plan-canvas.js', import.meta.url));
const health = { ok: true, app: 'database-plan-canvas', version: '1' };

async function runCli(t, args, handler) {
  const stateDir = await mkdtemp(path.join(tmpdir(), 'plan-canvas-transport-'));
  t.after(() => rmdir(stateDir));
  const requests = [];
  const server = createServer((req, res) => {
    requests.push(req.url);
    handler(req, res);
  });
  await once(server.listen(0, '127.0.0.1'), 'listening');
  t.after(() => {
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  });

  return new Promise(resolve => {
    execFile(process.execPath, [cli, ...args], {
      encoding: 'utf8',
      env: {
        ...process.env,
        DATABASE_PLAN_CANVAS_PORT: String(server.address().port),
        DATABASE_PLAN_CANVAS_STATE_DIR: stateDir,
      },
      timeout: 5000,
      windowsHide: true,
    }, (error, stdout, stderr) => {
      resolve({ code: error ? error.code : 0, stdout, stderr, requests });
    });
  });
}

async function runAwait(t, respond) {
  const result = await runCli(t, ['await', 'review.md'], (req, res) => {
    if (req.url === '/health') return res.end(JSON.stringify(health));
    res.writeHead(200, { 'content-type': 'application/json' });
    respond(res);
  });
  assert.equal(result.requests.length, 2);
  assert.equal(result.requests[0], '/health');
  assert.match(result.requests[1], /^\/api\/await\?key=[a-f0-9]{12}$/);
  return result;
}

function endWithoutFinalChunk(res, partialBody) {
  const socket = res.socket;
  // Flush headers and body bytes, then close without terminating the HTTP message.
  res.write(partialBody, () => socket.end());
}

function assertExit(result, code) {
  assert.equal(result.code, code, JSON.stringify({ stdout: result.stdout, stderr: result.stderr }));
  return JSON.parse(result.stdout);
}

test('await reports interrupted feedback and supplies recovery advice', async t => {
  const result = await runAwait(t, res => {
    endWithoutFinalChunk(res, ' \n{"status":"feedback","items":[{"kind":"verdict","verdict":"approve"}');
  });
  const body = assertExit(result, 1);
  assert.deepEqual(Object.keys(body), ['error']);
  assert.match(body.error, /await response was interrupted/i);
  assert.match(body.error, /re-run await to collect queued feedback/i);
  assert.match(body.error, /ask the user to resend any missing feedback/i);
});

test('await still returns feedback and next steps after a heartbeat', async t => {
  const payload = { status: 'feedback', items: [{ kind: 'chat', text: 'Please revise this section.' }] };
  const result = await runAwait(t, res => {
    res.write(' ');
    res.end(JSON.stringify(payload));
  });
  const { next_step: nextStep, ...body } = assertExit(result, 0);
  assert.deepEqual(body, payload);
  assert.match(nextStep, /answer in the canvas and keep listening/);
});

test('await still reports a user-ended review', async t => {
  const payload = { status: 'ended', items: [], endedBy: 'user' };
  const result = await runAwait(t, res => res.end(JSON.stringify(payload)));
  const { next_step: nextStep, ...body } = assertExit(result, 0);
  assert.deepEqual(body, payload);
  assert.match(nextStep, /Stop polling/);
});

test('await still reports a waiting response', async t => {
  const payload = { status: 'waiting' };
  const result = await runAwait(t, res => res.end(JSON.stringify(payload)));
  assert.deepEqual(assertExit(result, 0), payload);
});

test('await distinguishes complete invalid JSON from an interrupted response', async t => {
  const result = await runAwait(t, res => res.end('{"status":'));
  const body = assertExit(result, 1);
  assert.match(body.error, /await response was not JSON/i);
  assert.match(body.error, /ask the user to resend any missing feedback/i);
});

test('await handles an interrupted health check as an unavailable server', async t => {
  const result = await runCli(t, ['await', 'review.md'], (req, res) => {
    endWithoutFinalChunk(res, '{"ok":true');
  });
  assert.deepEqual(result.requests, ['/health']);
  const body = assertExit(result, 0);
  assert.equal(body.status, 'no-server');
  assert.match(body.hint, /health check failed/i);
  assert.match(body.hint, /server.*same state directory and port/i);
  assert.match(body.hint, /re-run `await` for the same artifact/i);
  assert.doesNotMatch(body.hint, /\b(?:open|reopen)\b/i);
});
