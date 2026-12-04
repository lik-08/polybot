import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { access, readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

if (process.argv[2] !== '--disposable') {
  throw Error('Use --disposable from a test-only checkout. This smoke check writes synthetic history.');
}
try {
  await access('.local');
  throw Error('This checkout already has .local data. Use a fresh test-only checkout.');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
await access('.next/BUILD_ID');
const port = Number(process.env.POLYBOT_SMOKE_PORT || 3187);
assert(Number.isInteger(port) && port >= 1024 && port <= 65535, 'Invalid smoke port.');
const base = 'http://127.0.0.1:' + port;
const snapshot = JSON.parse(await readFile(new URL('../src/lib/btc-demo.json', import.meta.url), 'utf8'));
const sourceLabel = 'Synthetic paper v1 smoke';
let server;
async function request(path, payload, origin = base) {
  return fetch(base + path, {
    ...(payload ? { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify(payload) } : {}),
    signal: AbortSignal.timeout(12000),
  });
}
async function send(path, payload) {
  const response = await request(path, payload);
  assert.equal(response.status, 200, await response.clone().text());
  return response.json();
}
async function start() {
  const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', POLYBOT_ACCESS_MODE: 'local' },
  });
  server = child;
  let output = '';
  child.stdout.on('data', chunk => { output = (output + chunk).slice(-4000); });
  child.stderr.on('data', chunk => { output = (output + chunk).slice(-4000); });
  const started = Date.now();
  while (!/Ready in/.test(output)) {
    if (child.exitCode !== null || Date.now() - started >= 20000) throw Error('Local startup failed. ' + output);
    await delay(100);
  }
  const response = await request('/api/research/runs');
  assert.equal(response.status, 200);
}
async function stop() {
  if (!server || server.exitCode !== null || server.signalCode !== null) return;
  const child = server;
  await new Promise(resolve => {
    const timer = setTimeout(() => child.kill('SIGKILL'), 2500);
    child.once('exit', () => { clearTimeout(timer); resolve(); });
    child.kill();
  });
  server = undefined;
}
try {
  await start();
  for (const [route, heading] of [['/btc', 'Opening Control Center'], ['/simulated-trading', 'Opening Control Center']]) {
    const response = await request(route);
    assert.equal(response.status, 200);
    assert((await response.text()).includes(heading), route + ' did not serve the app shell.');
  }
  const input = { snapshot, sourceLabel, mode: 'replay' };
  assert.equal((await request('/api/research/btc', input, 'https://invalid.example')).status, 403);
  assert.equal((await send('/api/research/runs')).runs.length, 0);
  const replay = await send('/api/research/btc', input);
  assert.equal(replay.assessment.status, 'PAPER_CANDIDATE');
  assert.equal(replay.ordersEnabled, false);
  const stale = await send('/api/research/btc', { ...input, mode: 'current' });
  assert.equal(stale.assessment.status, 'SKIP');
  assert.equal(stale.ordersEnabled, false);
  const terms = {
    source: 'saved-run', runId: replay.id, requestId: randomUUID(), contracts: 1,
    openingBrtiAverage: 75000, closingBrtiAverage: 75100,
  };
  const settlement = (await send('/api/research/simulations', terms)).simulation;
  assert.equal(settlement.ordersEnabled, false);
  assert.equal(settlement.verifiedOutcome, false);
  assert.equal(settlement.runId, replay.id);
  assert.deepEqual((await send('/api/research/simulations', terms)).simulation, settlement);
  await stop();
  await start();
  const saved = (await send('/api/research/runs')).runs;
  assert.deepEqual(new Set(saved.map(run => run.id)), new Set([stale.id, replay.id]));
  const history = (await send('/api/research/simulations')).runs;
  assert.deepEqual(history.map(run => run.id), [settlement.id]);
  console.log('PASS: pages, cross-origin rejection, replay, stale skip, duplicate retry, and history after restart. No orders.');
} finally {
  await stop();
}
